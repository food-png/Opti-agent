"""Optimizer: list cheaper candidates and price them (CF-2, CF-3). Plain code, no LLM."""
from config import BASE_BY_TIER, TASKS, TIER_RANK
from cost import cost_high, cost_low, price, think_share


def price_candidates(group, info, mon):
    """Candidates = every model that is not the current base model and not a higher tier.
    A model with an UNKNOWN price is dropped and listed as 'cost UNKNOWN' (test C10)."""
    cfg = TASKS[group["task_type"]]
    rows = list(zip(group["ins"], group["outs"]))
    base = BASE_BY_TIER[group["tier"]]
    cands, unknown = [], []
    for mid, m in info["models"].items():
        if mid == base or TIER_RANK[m["tier"]] > TIER_RANK[group["tier"]]:
            continue
        pi, po = price(m, "price_in"), price(m, "price_out")
        if pi is None or po is None:
            unknown.append(mid)
            continue
        lo = cost_low(rows, pi, po)
        hi = cost_high(rows, pi, po, cfg["overhead"], think_share(m, cfg))
        cands.append({"model_id": mid, "cost_low": round(lo * mon, 4), "cost_high": round(hi * mon, 4),
                      "decision": None, "rule_ids": [], "need_tokens": 0,
                      "window_tokens": 0, "rows_not_fit": 0})
    return cands, unknown
