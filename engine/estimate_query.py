"""Estimate the cost of ONE typed query. No model is called (file 07 formulas).
Reference code for the TypeScript version in the UI. Reads task_stats from results.json.
  python estimate_query.py --text "Reply to a customer ..." --task customer_support_reply
"""
import argparse
import json
import math
import os

from config import HIGH_BUFFER, TASKS
from cost import is_num, load_model_info, price, think_share, val

HERE = os.path.dirname(os.path.abspath(__file__))


def estimate(chars, task, info, task_stats, extra_tokens=0):
    """chars = length of the typed text. Returns tokens, cost per query and per 1,000 queries (USD, INR)."""
    cfg = TASKS[task]
    st = task_stats["tasks"][task]
    lo_in = math.ceil(chars / 5) + extra_tokens
    hi_in = math.ceil(chars / 3) + extra_tokens + cfg["overhead"]
    p50, p95 = st["output_p50"], st["output_p95"]
    rows = []
    for mid, m in info["models"].items():
        pi, po = price(m, "price_in"), price(m, "price_out")
        if pi is None or po is None:
            rows.append({"model_id": mid, "cost_unknown": True})
            continue
        hi_out = p95 + math.ceil(think_share(m, cfg) * p95)
        lo = (lo_in * pi + p50 * po) / 1e6
        hi = HIGH_BUFFER * (hi_in * pi + hi_out * po) / 1e6
        limit = val(m, "context_window")
        tpm = val(m, "provider_limit_tpm")
        if is_num(tpm) and is_num(limit):
            limit = min(limit, tpm)
        fits = is_num(limit) and hi_in + hi_out <= limit
        rows.append({"model_id": mid, "cost_low": lo, "cost_high": hi,
                     "per_1000_usd": (round(lo * 1000, 4), round(hi * 1000, 4)),
                     "per_1000_inr": (round(lo * 1000 * info["fx"], 2), round(hi * 1000 * info["fx"], 2)),
                     "fits": fits, "decision": "OK" if fits else "VETO",
                     "needs_human_check": cfg["high_risk"], "quality": "Answer quality NOT TESTED"})
    return {"tokens_in": (lo_in, hi_in), "tokens_out": (p50, p95), "label": "ESTIMATED", "models": rows}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--text", required=True)
    ap.add_argument("--task", required=True, choices=list(TASKS))
    ap.add_argument("--results", default=os.path.join(HERE, "out", "results.json"))
    ap.add_argument("--model-info", default=os.path.join(HERE, "data", "model_info.json"))
    a = ap.parse_args()
    out = estimate(len(a.text), a.task, load_model_info(a.model_info), json.load(open(a.results))["task_stats"])
    print("tokens in", out["tokens_in"], "| tokens out", out["tokens_out"], "|", out["label"])
    for r in out["models"]:
        if r.get("cost_unknown"):
            print(r["model_id"], "cost UNKNOWN"); continue
        print(r["model_id"], "USD/1000", r["per_1000_usd"], "INR/1000", r["per_1000_inr"], r["decision"],
              "needs human check" if r["needs_human_check"] else "", "|", r["quality"])
