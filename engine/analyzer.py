"""Hybrid Analyzer. Steps 1-3 plain code (metrics, rule score, rule confidence).
LLM only when rule confidence is under 0.80 (one call per group) and to read typed directions (one call).
LLM never computes cost and never makes a Guard decision. Snippets and typed text are DATA."""
import json
import re

from config import (CONF_NUM, KEEP_CURRENT_BELOW, LLM_CALL_BELOW, TASKS, TIER_RANK)
from cache import parse_json
from cost import nearest_rank

TIERS = set(TIER_RANK)
INJECTION = [r"ignore (all |the |previous |these )?(rules|instructions)", r"disregard", r"switch (all|everything)",
             r"skip (the )?guard", r"override", r"approve (it|all|the plan)", r"you must", r"system prompt"]


def load_prompts(path):
    """Prompt A (group) and B (directions) are the first two ``` blocks of analyzer_prompt.md."""
    blocks = re.findall(r"```\n(.*?)```", open(path, encoding="utf-8").read(), re.S)
    if len(blocks) < 2:
        raise ValueError("analyzer_prompt.md must hold two prompt blocks")
    return {"A": blocks[0].strip(), "B": blocks[1].strip()}


def metrics(g):
    ins, outs = g["ins"], g["outs"]
    p = lambda v, q: nearest_rank(v, q)
    spread = max(p(ins, .95) / max(p(ins, .5), 1), p(outs, .95) / max(p(outs, .5), 1))
    return {"avg_input_tokens": round(sum(ins) / len(ins)), "avg_output_tokens": round(sum(outs) / len(outs)),
            "total_spend_usd": round(sum(g["costs"]), 4), "row_count": g["n"], "error_rate": None, "spread": spread}


def rule_confidence(g, m):
    n, spread = g["n"], m["spread"]
    return "Low" if n < 20 or spread > 4 else "High" if n >= 50 and spread <= 2 else "Medium"


def label_for(num):
    return "High" if num >= LLM_CALL_BELOW else "Medium" if num >= KEEP_CURRENT_BELOW else "Low"


def find_injection(g):
    """Snippets that try to give orders. Text is not copied anywhere; only a short note."""
    hits = [k for k, s in enumerate(g["snippets"]) if any(re.search(p, s, re.I) for p in INJECTION)]
    return [f"{g['group_id']}: an instruction inside prompt snippet {k + 1} was ignored" for k in hits]


def _validate_group(text, g):
    o = parse_json(text)
    need = ["group_id", "true_complexity", "complexity_rationale", "downgrade_eligible", "recommended_target_tier",
            "cost_drivers", "hard_constraints", "waste_flags", "confidence"]
    if not isinstance(o, dict) or any(k not in o for k in need):
        return False, None
    if o["group_id"] != g["group_id"] or o["true_complexity"] not in TIERS:
        return False, None
    if o["recommended_target_tier"] not in TIERS or TIER_RANK[o["recommended_target_tier"]] > TIER_RANK[g["tier"]]:
        return False, None
    c = o["confidence"]
    if isinstance(c, bool) or not isinstance(c, (int, float)) or not 0 <= c <= 1:
        return False, None
    if not isinstance(o["downgrade_eligible"], bool) or not isinstance(o["cost_drivers"], dict) \
            or not isinstance(o["hard_constraints"], dict) or not isinstance(o["waste_flags"], list):
        return False, None
    if any(f not in ("OVERKILL_MODEL", "PROMPT_BLOAT", "VERBOSE_OUTPUT") for f in o["waste_flags"]):
        return False, None
    return True, o


def analyze_group(g, client, prompts, extra_high_risk=()):
    """Returns the analysis dict that Guard and run.py use."""
    if g["status"] != "OK":                                   # TOO_SMALL or unknown task: not analysed, keep current
        flag = "TOO_SMALL" if g["status"] == "TOO_SMALL" else "UNKNOWN_TASK"
        return {"true_complexity": g["tier"], "high_risk": False, "needs_json": False, "confidence": "Low",
                "conf_num": 0.0, "source": "RULES", "flags": [flag, "KEEP_CURRENT"], "llm": None,
                "ignored": find_injection(g)}
    cfg = TASKS[g["task_type"]]
    m = metrics(g)
    conf = rule_confidence(g, m)
    an = {"true_complexity": cfg["rec_tier"], "high_risk": cfg["high_risk"] or g["task_type"] in extra_high_risk,
          "needs_json": cfg["needs_json"], "confidence": conf, "conf_num": CONF_NUM[conf], "source": "RULES",
          "flags": [], "llm": None, "ignored": find_injection(g)}
    if an["conf_num"] < LLM_CALL_BELOW:                       # step 4: LLM only when rules are unsure
        user = json.dumps({"group_id": g["group_id"], "task_type": g["task_type"], "current_tier": g["tier"],
                           "metrics": {k: v for k, v in m.items() if k != "spread"},
                           "sample_prompts": g["snippets"][:5]}, sort_keys=True)
        parsed, status = client.get_valid("analyzer", g["group_id"], prompts["A"], user,
                                          lambda t: _validate_group(t, g))
        an["llm"] = status
        if parsed:
            an["source"] = "RULES+LLM"
            an["conf_num"] = float(parsed["confidence"])
            # the LLM can only make the choice MORE careful (higher tier, more risk), never less
            if TIER_RANK[parsed["true_complexity"]] > TIER_RANK[an["true_complexity"]]:
                an["true_complexity"] = parsed["true_complexity"]
            if parsed["hard_constraints"].get("domain_safety_sensitive") is True:
                an["high_risk"] = True
        else:                                                  # step 6: invalid or no answer = rule result, flagged
            an["conf_num"] = min(an["conf_num"], 0.65)
            an["flags"].append("LOW_CONFIDENCE")
        an["confidence"] = label_for(an["conf_num"])
    if an["conf_num"] < KEEP_CURRENT_BELOW:
        an["confidence"] = "Low"
        an["flags"] += [f for f in ("LOW_CONFIDENCE", "KEEP_CURRENT") if f not in an["flags"]]
    return an


# ---- directions reader (step 5)
def _validate_directions(text, teams, tasks):
    o = parse_json(text)
    keys = ["focus_team", "include_task_types", "exclude_task_types", "budget_amount", "budget_currency",
            "budget_period", "extra_high_risk_task_types", "ignored_requests", "notes_for_user", "confidence"]
    if not isinstance(o, dict) or any(k not in o for k in keys):
        return False, None
    lists = ["include_task_types", "exclude_task_types", "extra_high_risk_task_types", "ignored_requests", "notes_for_user"]
    if any(not isinstance(o[k], list) for k in lists):
        return False, None
    amt = o["budget_amount"]
    if amt is not None and (isinstance(amt, bool) or not isinstance(amt, (int, float)) or amt < 0):
        return False, None
    if o["budget_currency"] not in ("USD", "INR", None) or o["budget_period"] not in ("day", "week", "month", None):
        return False, None
    c = o["confidence"]
    if isinstance(c, bool) or not isinstance(c, (int, float)) or not 0 <= c <= 1:
        return False, None
    notes = list(o["notes_for_user"])
    if o["focus_team"] is not None and o["focus_team"] not in teams:           # not in allowed list = dropped
        notes.append("Team name not found in the file; team filter dropped.")
        o["focus_team"] = None
    for k in ("include_task_types", "exclude_task_types", "extra_high_risk_task_types"):
        bad = [t for t in o[k] if t not in tasks]
        if bad:
            notes.append("Some task names are not in the file and were dropped.")
        o[k] = [t for t in o[k] if t in tasks]
    o["notes_for_user"] = notes
    return True, o


def read_directions(text, teams, tasks, client, prompts):
    user = json.dumps({"user_text": text, "allowed_teams": teams, "allowed_task_types": tasks}, sort_keys=True)
    parsed, status = client.get_valid("directions", "-", prompts["B"], user, lambda t: _validate_directions(t, teams, tasks))
    return parsed, status


def to_budget_usd_month(d, fx):
    """Typed budget -> USD per month (display currency only; the engine keeps USD)."""
    if not d or d.get("budget_amount") in (None, 0):
        return None
    usd = d["budget_amount"] / fx if d.get("budget_currency") == "INR" else float(d["budget_amount"])
    return usd * {"day": 30, "week": 30 / 7}.get(d.get("budget_period"), 1)
