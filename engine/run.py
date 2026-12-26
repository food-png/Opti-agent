"""OptiAgent engine: one command writes out/results.json and out/call_log.csv.
  python run.py                       (sample, offline, zero network calls)
  python run.py --csv my.csv --budget-usd 20
  python run.py --mode live           (needs .env; real Groq calls only on a cache miss, cap 30)
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone

import advisor
import analyzer
import guard
import optimizer
import preprocess
from cache import LLMClient
from config import BASE_BY_TIER, TASKS
from cost import load_model_info, month_factor

HERE = os.path.dirname(os.path.abspath(__file__))


def _p(*a):
    return os.path.join(HERE, *a)


def build(args, client):
    info = load_model_info(args.model_info)
    prompts = analyzer.load_prompts(args.prompts)
    events, ignored, notes = [], [], []

    # first pass: only to learn the allowed team and task names for the directions reader
    first = preprocess.prepare(args.csv, info)
    directions, filt = None, {}
    if args.directions:
        directions, st = analyzer.read_directions(args.directions, first["teams"], first["task_types"], client, prompts)
        if directions:
            filt = dict(focus_team=directions["focus_team"], include=directions["include_task_types"] or None,
                        exclude=directions["exclude_task_types"] or None)
            ignored += directions["ignored_requests"]
            notes += directions["notes_for_user"]
            events.append(dict(step="directions", agent="directions", group_id=None, decision=None, rule_ids=[],
                               text="Typed directions read into fixed fields (user must confirm in the UI)."))
        else:
            notes.append("Typed directions could not be read (no valid LLM answer). Fill the fields by hand.")
            events.append(dict(step="directions", agent="directions", group_id=None, decision=None, rule_ids=[],
                               text="Directions reader fell back: no fields filled."))
    prep = preprocess.prepare(args.csv, info, **filt) if filt else first
    notes += prep["notes"]
    mon = month_factor(prep["days"])
    period = "month" if prep["days"] else "total"
    extra_hr = set(directions["extra_high_risk_task_types"]) if directions else set()

    groups_out, entries, llm_groups = [], [], 0
    for g in prep["groups"]:
        an = analyzer.analyze_group(g, client, prompts, extra_hr)
        ignored += an["ignored"]
        llm_groups += 1 if an["llm"] else 0
        cur = sum(g["costs"]) * mon
        cands, unknown = ([], [])
        if g["status"] == "OK" and "KEEP_CURRENT" not in an["flags"]:
            cands, unknown = optimizer.price_candidates(g, info, mon)
            for c in cands:
                guard.check_candidate(g, an, c, info, args.limits)
        rec = guard.recommend(cands, cur) if cands else None
        entries.append((cur, rec))
        flags = list(an["flags"])
        if an["high_risk"] and rec:
            flags.append("NEEDS_HUMAN_APPROVAL")
        groups_out.append({"group_id": g["group_id"], "n": g["n"], "high_risk": an["high_risk"],
                           "confidence": an["confidence"], "current_usd": round(cur, 4),
                           "recommended_model_id": rec["model_id"] if rec else None, "candidates": cands,
                           "status": g["status"], "flags": flags, "cost_unknown_models": unknown})
        src = "LLM used" if an["llm"] == "OK" else ("LLM failed, rule result kept" if an["llm"] else "rules, no LLM call")
        events.append(dict(step="analyzer", agent="analyzer", group_id=g["group_id"], decision=None, rule_ids=[],
                           text=f"{g['n']} rows, confidence {an['confidence']} ({src})."
                                + (" Not analysed: keep current." if "KEEP_CURRENT" in an["flags"] else "")))
        for c in cands:
            if c["decision"] in ("VETO", "WARN"):
                extra = f" {c['rows_not_fit']} of {g['n']} rows do not fit." if c["rows_not_fit"] else ""
                events.append(dict(step="guard", agent="guard", group_id=g["group_id"], decision=c["decision"],
                                   rule_ids=c["rule_ids"], text=f"{c['model_id']}: {c['decision']} ({', '.join(c['rule_ids'])}).{extra}"))

    plan = guard.plan_totals(entries)
    budget = args.budget_usd
    if budget is None and directions:
        budget = analyzer.to_budget_usd_month(directions, info["fx"])
    level, decision = guard.budget_check(plan["low"], plan["high"], budget if period == "month" else None)
    if budget is not None and period != "month":
        level = "Budget not given"
        notes.append("Budget ignored: no timestamps, so no monthly figure.")
    plan.update(budget_usd=round(budget, 4) if (budget is not None and period == "month") else None,
                quota_level=level, decision=decision)
    if decision:
        events.append(dict(step="guard", agent="guard", group_id=None, decision=decision, rule_ids=["GR-Q1"],
                           text=f"Budget check: {level}."))
    for t in ignored:
        events.append(dict(step="analyzer", agent="analyzer", group_id=None, decision=None, rule_ids=[], text="Ignored request: " + t))

    src = "RULES, no LLM call" if not llm_groups else f"RULES + LLM for {llm_groups} group(s)"
    res = {"meta": {"data_label": args.data_label, "model_info_label": f"OFFICIAL SOURCES, checked {info['checked']}",
                    "currency": "USD", "rows_used": prep["rows_used"], "days": prep["days"],
                    "analyzer_source": src, "period": period,
                    "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "rows_rejected": prep["rows_rejected"], "current_cost_label": prep["cost_label"],
                    "reject_reasons": prep["reject_reasons"], "notes": notes},
           "groups": groups_out, "plan": plan,
           "task_stats": {"label": args.data_label, "rule": "nearest rank, all tiers", "tasks": prep["task_stats"]},
           "approval": {"status": "PENDING", "ticked_high_risk": [], "decided_at": None}}
    if directions:
        res["directions"] = {k: directions[k] for k in ("focus_team", "include_task_types", "exclude_task_types",
                             "budget_amount", "budget_currency", "budget_period", "extra_high_risk_task_types")}
        res["directions"]["ignored_requests"] = ignored
    adv = advisor.advise(res, client)
    events.append(dict(step="advisor", agent="advisor", group_id=None, decision=None, rule_ids=[],
                       text=f"Summary written by {adv['source']}."))
    res["advisor"] = adv
    res["call_summary"] = client.summary()
    res["events"] = events
    return res


def main(argv=None, client=None):
    ap = argparse.ArgumentParser(description="OptiAgent engine")
    ap.add_argument("--csv", default=_p("data", "optiagent_sample.csv"))
    ap.add_argument("--model-info", default=_p("data", "model_info.json"))
    ap.add_argument("--prompts", default=_p("prompts", "analyzer_prompt.md"))
    ap.add_argument("--out", default=_p("out"))
    ap.add_argument("--cache", default=_p("data", "llm_cache.json"))
    ap.add_argument("--mode", choices=["offline", "live"], default="offline")
    ap.add_argument("--budget-usd", type=float, default=None, help="monthly budget in USD")
    ap.add_argument("--directions", default=None, help="typed directions (one LLM call)")
    ap.add_argument("--data-label", default="SYNTHETIC")
    ap.add_argument("--env", default=_p("..", ".env"))
    args = ap.parse_args(argv)
    args.limits = {}
    if client is None:
        client = LLMClient.from_env(args.mode, args.cache, args.env)
    try:
        res = build(args, client)
    except (preprocess.PreprocessError, preprocess.StopRun) as e:
        print(str(e))
        return None
    os.makedirs(args.out, exist_ok=True)
    tmp = os.path.join(args.out, "results.json.tmp")
    json.dump(res, open(tmp, "w", encoding="utf-8"), indent=1)
    os.replace(tmp, os.path.join(args.out, "results.json"))
    client.write_log(os.path.join(args.out, "call_log.csv"))
    p = res["plan"]
    print(f"rows {res['meta']['rows_used']} | days {res['meta']['days']} | current {p['current']} | "
          f"only-OK {p['low']}..{p['high']} | all ticked {p['if_all_ticked_low']}..{p['if_all_ticked_high']}")
    print(f"LLM calls this run: {res['call_summary']} | advisor: {res['advisor']['source']} | wrote {args.out}")
    return res


if __name__ == "__main__":
    sys.exit(0 if main() else 2)
