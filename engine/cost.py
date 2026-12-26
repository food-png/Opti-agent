"""Cost math (CF-1 .. CF-5). Plain code, no LLM. Prices are USD per 1M tokens."""
import json
import math

from config import HIGH_BUFFER


def load_model_info(path):
    raw = json.load(open(path, encoding="utf-8"))
    dates = []

    def walk(x):
        if isinstance(x, dict):
            d = x.get("checked_date")
            if isinstance(d, str):
                dates.append(d)
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(raw)
    return {"raw": raw, "models": {m["model_id"]: m for m in raw["models"]},
            "fx": raw["fx"]["usd_inr"]["value"], "checked": max(dates) if dates else "UNKNOWN"}


def is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def val(model, key):
    """Value of a model fact, or 'UNKNOWN' when the key is missing."""
    f = model.get(key)
    return f.get("value", "UNKNOWN") if isinstance(f, dict) else "UNKNOWN"


def price(model, key):
    v = val(model, key)
    return v if is_num(v) else None          # None = UNKNOWN price (test C10)


def nearest_rank(values, p):
    v = sorted(values)
    return v[math.ceil(p * len(v)) - 1]


def think_share(model, task_cfg):
    """Reasoning share counts when the model reasons or we do not know (UNKNOWN)."""
    return task_cfg["share"] if val(model, "reasoning") in (True, "UNKNOWN") else 0


def row_cost(i, o, p_in, p_out):
    return (i * p_in + o * p_out) / 1e6


def cost_low(rows, p_in, p_out, cached_share=0.0, p_cached=None):
    """CF-2. rows = [(in, out)]. cached_share>0 = prompt_cache setting (low case only)."""
    eff_in = p_in if not cached_share else (1 - cached_share) * p_in + cached_share * p_cached
    return sum(row_cost(i, o, eff_in, p_out) for i, o in rows)


def cost_high(rows, p_in, p_out, overhead=0, think=0.0):
    """CF-3: overhead tokens on input, reasoning tokens on output, then x1.10. No cache hit assumed."""
    return HIGH_BUFFER * sum(row_cost(i + overhead, o + math.ceil(think * o), p_in, p_out) for i, o in rows)


def month_factor(days):
    """CF-5. No days (no timestamp) = no monthly figure, factor 1 and period 'total'."""
    return 30 / days if days else 1.0


def to_inr(usd, fx):
    return usd * fx
