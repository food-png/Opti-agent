"""LLM access in ONE place: cache, call cap, call_log, Groq client, fake client for tests.
Logs never hold prompt text or keys. Saved answers hold only the model's answer."""
import csv
import hashlib
import json
import os
import re
import time
import urllib.request
from datetime import datetime, timezone

from config import ADVISOR_CAP, CALL_LOG_COLUMNS, PROMPT_VERSION, REAL_CALL_CAP


class LLMError(Exception):
    """Short error code only (e.g. 'HTTP 429', 'timeout'). Never the body of a response."""


def load_env(path=".env"):
    """Tiny .env reader. Real environment variables win."""
    env = {}
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    for k in ("GROQ_API_KEY", "GROQ_MODEL", "GROQ_BASE_URL"):
        if os.environ.get(k):
            env[k] = os.environ[k]
    return env


def parse_json(text):
    """Take the first {...} block, even when the model adds fences or words around it."""
    if not isinstance(text, str):
        return None
    t = re.sub(r"```(?:json)?", "", text)
    a, b = t.find("{"), t.rfind("}")
    if a < 0 or b <= a:
        return None
    try:
        return json.loads(t[a:b + 1])
    except ValueError:
        return None


class LLMClient:
    """mode: 'offline' (cache only, no network) | 'live' (cache first, Groq on a miss) | 'fake' (tests)."""

    def __init__(self, mode="offline", cache_path="data/llm_cache.json", model=None, api_key=None,
                 base_url=None, fake=None, real_cap=REAL_CALL_CAP, advisor_cap=ADVISOR_CAP):
        self.mode, self.cache_path, self.model = mode, cache_path, model or "none"
        self.api_key = api_key
        self.base_url = (base_url or "https://api.groq.com/openai/v1").rstrip("/")   # CHECK ON THE DAY
        self.fake, self.real_cap, self.advisor_cap = fake, real_cap, advisor_cap
        self.log, self._n = [], 0
        self.db = {"_meta": {"real_calls": 0, "advisor_calls": 0}, "entries": {}}
        if os.path.exists(cache_path):
            try:
                self.db = json.load(open(cache_path, encoding="utf-8"))
                self.db.setdefault("_meta", {"real_calls": 0, "advisor_calls": 0})
                self.db.setdefault("entries", {})
            except ValueError:
                pass

    @classmethod
    def from_env(cls, mode, cache_path, env_path=".env"):
        env = load_env(env_path)
        if mode == "live" and not (env.get("GROQ_API_KEY") and env.get("GROQ_MODEL")):
            print("Live mode needs GROQ_API_KEY and GROQ_MODEL in .env. Using offline mode.")
            mode = "offline"
        return cls(mode, cache_path, env.get("GROQ_MODEL"), env.get("GROQ_API_KEY"), env.get("GROQ_BASE_URL"))

    # ---- helpers
    def _save(self):
        os.makedirs(os.path.dirname(self.cache_path) or ".", exist_ok=True)
        tmp = self.cache_path + ".tmp"
        json.dump(self.db, open(tmp, "w", encoding="utf-8"), indent=1)
        os.replace(tmp, self.cache_path)

    def _key(self, agent, system, user):
        raw = "|".join([agent, self.model, PROMPT_VERSION, system, user])
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]

    def _row(self, agent, gid, hit, tin, tout, lat, status, err=""):
        self._n += 1
        row = dict(timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"), call_id=f"c{self._n:03d}",
                   agent=agent, group_id=gid, model_id=self.model, cache_hit=hit, input_tokens=tin,
                   output_tokens=tout, latency_sec=round(lat, 2), status=status, error=err)
        self.log.append(row)
        return row

    def real_calls_total(self):
        return self.db["_meta"]["real_calls"]

    def can_call(self, agent):
        if self.mode == "offline":
            return False, "offline_cache_miss"
        if self.db["_meta"]["real_calls"] >= self.real_cap:
            return False, "cap_reached"
        if agent == "advisor" and self.db["_meta"]["advisor_calls"] >= self.advisor_cap:
            return False, "advisor_cap_reached"
        return True, ""

    def _transport(self, agent, system, user):
        if self.mode == "fake":
            try:
                out = self.fake.complete(agent, system, user)
            except Exception as e:                                   # fake errors = test errors
                raise LLMError(str(e)[:40])
            return out["text"], out.get("in_tokens", 0), out.get("out_tokens", 0)
        body = json.dumps({"model": self.model, "temperature": 0,
                           "messages": [{"role": "system", "content": system},
                                        {"role": "user", "content": user}]}).encode("utf-8")
        req = urllib.request.Request(self.base_url + "/chat/completions", data=body, method="POST", headers={
            "Authorization": "Bearer " + str(self.api_key), "Content-Type": "application/json",
            "User-Agent": "OptiAgent/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            u = data.get("usage", {})
            return data["choices"][0]["message"]["content"], u.get("prompt_tokens", 0), u.get("completion_tokens", 0)
        except urllib.error.HTTPError as e:
            raise LLMError(f"HTTP {e.code}")
        except TimeoutError:
            raise LLMError("timeout")
        except (urllib.error.URLError, OSError):
            raise LLMError("network")
        except (KeyError, IndexError, ValueError):
            raise LLMError("bad_response")

    # ---- main entry
    def get_valid(self, agent, gid, system, user, validate):
        """validate(text) -> (ok, parsed). Returns (parsed, 'OK') or (None, 'FALLBACK').
        Invalid answer = one retry, then fallback. Only valid answers are saved to the cache."""
        key = self._key(agent, system, user)
        for attempt in (1, 2):
            t0 = time.perf_counter()
            hit = self.db["entries"].get(key)
            if hit:
                ok, parsed = validate(hit["text"])
                if ok:
                    self._row(agent, gid, True, hit.get("in", 0), hit.get("out", 0), time.perf_counter() - t0, "OK")
                    return parsed, "OK"
                del self.db["entries"][key]                          # old answer no longer valid
            allowed, why = self.can_call(agent)
            if not allowed:
                self._row(agent, gid, "na", 0, 0, 0, "FALLBACK", why)   # no network attempt made
                return None, "FALLBACK"
            self.db["_meta"]["real_calls"] += 1
            if agent == "advisor":
                self.db["_meta"]["advisor_calls"] += 1
            self._save()                                             # count survives a crash
            try:
                text, tin, tout = self._transport(agent, system, user)
            except LLMError as e:
                self._row(agent, gid, False, 0, 0, time.perf_counter() - t0, "RETRY" if attempt == 1 else "FALLBACK", str(e))
                continue
            ok, parsed = validate(text)
            lat = time.perf_counter() - t0
            if ok:
                self.db["entries"][key] = {"text": text, "agent": agent, "group_id": gid, "in": tin, "out": tout}
                self._save()
                self._row(agent, gid, False, tin, tout, lat, "OK")
                return parsed, "OK"
            self._row(agent, gid, False, tin, tout, lat, "RETRY" if attempt == 1 else "FALLBACK", "invalid_output")
        return None, "FALLBACK"

    def write_log(self, path):
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=CALL_LOG_COLUMNS)
            w.writeheader()
            for r in self.log:
                w.writerow({**r, "cache_hit": str(r["cache_hit"]).lower()})

    def summary(self):
        real = [r for r in self.log if r["cache_hit"] in (True, False)]
        return {"calls": len(real), "cache_hits": sum(1 for r in real if r["cache_hit"] is True)}
