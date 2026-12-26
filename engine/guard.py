"""Predictive Guard. Plain code, no LLM. Every VETO/WARN comes from a rule + model_info.json values.
Rules follow your summary of file 04. GR-Q2/Q3 are NOT written (file 04 not attached): see handoff."""
import math

from config import (BUDGET_SUFFICIENT, CONTEXT_MARGIN, TASKS, TIER_RANK, WEAK_EVIDENCE_ROWS)
from cost import is_num, think_share, val


def check_candidate(g, an, cand, info, limits=None):
    """Fill decision, rule_ids, need_tokens, window_tokens, rows_not_fit on `cand` (GR-P, C, O, U, F, L, B, R, T, E)."""
    m = info["models"][cand["model_id"]]
    cfg = TASKS[g["task_type"]]
    ov, think = cfg["overhead"], think_share(m, cfg)
    maxi, maxo = max(g["ins"]), max(g["outs"])
    need = maxi + ov + maxo + math.ceil(think * maxo)          # GR-P: high prediction of the biggest request
    ctx, mx, tpm = val(m, "context_window"), val(m, "max_output"), val(m, "provider_limit_tpm")
    if is_num(ctx) and limits and is_num(limits.get(cand["model_id"])):
        ctx = min(ctx, limits[cand["model_id"]])                # smaller of window and configured limit
    ids, level = [], ["OK"]

    def fire(rule, lv):
        ids.append(rule)
        if lv == "VETO" or level[0] == "OK":
            level[0] = lv

    if not is_num(ctx) or not is_num(mx):
        fire("GR-U1", "VETO")                                   # unknown limit = VETO
    else:
        if need > ctx:
            fire("GR-C1", "VETO")
        elif need > CONTEXT_MARGIN * ctx:
            fire("GR-C2", "WARN")
        if maxo > mx:
            fire("GR-O1", "VETO")
    if is_num(tpm) and need > tpm:
        fire("GR-L1", "VETO")                                   # one request bigger than tokens-per-minute
    if an["needs_json"] and val(m, "json_mode") is not True:
        fire("GR-F1", "VETO")                                   # missing or UNKNOWN needed feature
    if val(m, "reasoning") == "UNKNOWN":
        fire("GR-U2", "WARN")
    if m.get("batch"):
        fire("GR-B1", "WARN")
    below = TIER_RANK[m["tier"]] < TIER_RANK[an["true_complexity"]]
    if an["high_risk"]:
        fire("GR-R1", "WARN")
        if g["n"] < WEAK_EVIDENCE_ROWS or below:
            fire("GR-R2", "VETO")                               # high-risk with weak evidence
    elif below:
        fire("GR-T1", "WARN")
    if an["confidence"] == "Low":
        fire("GR-E1", "WARN")
    limit = min(ctx, tpm) if is_num(ctx) and is_num(tpm) else (ctx if is_num(ctx) else None)
    cand["decision"], cand["rule_ids"], cand["need_tokens"] = level[0], ids, need
    cand["window_tokens"] = ctx if is_num(ctx) else None
    cand["rows_not_fit"] = 0 if limit is None else sum(
        i + ov + o + math.ceil(think * o) > limit for i, o in zip(g["ins"], g["outs"]))
    return cand


def recommend(cands, current_month):
    """Cheapest OK, else cheapest WARN, else keep current (None). A saving counts only if cost_high < current."""
    good = [c for c in cands if c["cost_high"] < current_month and c["decision"] != "VETO"
            and "GR-E1" not in c["rule_ids"]]
    return min(good, key=lambda c: (c["decision"] != "OK", c["cost_high"]), default=None)


def plan_totals(entries):
    """entries = [(current_raw, picked_candidate_or_None)]. WARN picks stay on current in the plain plan (HA-2)."""
    p = dict(current=0.0, low=0.0, high=0.0, if_all_ticked_low=0.0, if_all_ticked_high=0.0)
    for c, pick in entries:
        lo, hi = (pick["cost_low"], pick["cost_high"]) if pick else (c, c)
        warn = bool(pick) and pick["decision"] == "WARN"
        p["current"] += c
        p["if_all_ticked_low"] += lo
        p["if_all_ticked_high"] += hi
        p["low"] += c if warn else lo
        p["high"] += c if warn else hi
    return {k: round(v, 4) for k, v in p.items()}


def budget_check(low, high, budget):
    """GR-Q1. Buffer 20%. Insufficient vetoes the whole PLAN (not single models)."""
    if budget is None:
        return "Budget not given", None
    if low > budget:
        return "Insufficient", "VETO"
    if high <= BUDGET_SUFFICIENT * budget:
        return "Sufficient", "OK"
    if high <= budget:
        return "Potentially insufficient", "WARN"
    return "High risk", "WARN"                                   # LOW <= B < HIGH
