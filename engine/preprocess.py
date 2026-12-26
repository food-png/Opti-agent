"""Preprocessor: flexible CSV -> clean rows -> groups. Plain code, no LLM (file 06 rules)."""
import math
import re
import warnings

import pandas as pd

from config import (BASE_BY_TIER, MAX_REJECT_SHARE, TASKS, TIER_RANK, TOO_SMALL_ROWS)
from cost import is_num, nearest_rank, price, row_cost, val

ALIASES = {
    "task_type": ["task_type", "task", "use_case", "feature"],
    "tier": ["model_tier", "tier"],
    "model": ["model_name", "model"],
    "input_tokens": ["input_tokens", "prompt_tokens", "tokens_in"],
    "output_tokens": ["output_tokens", "completion_tokens", "tokens_out"],
    "cost_usd": ["cost_usd"], "timestamp": ["timestamp"], "latency_sec": ["latency_sec"],
    "user_team": ["user_team"], "prompt_snippet": ["prompt_snippet"],
}


class PreprocessError(Exception):
    """Clear error for a bad file. `missing` lists columns the UI can ask the user to pick."""
    def __init__(self, message, missing=None):
        super().__init__(message)
        self.missing = missing or []


class StopRun(Exception):
    """Run must stop with a message (more than 50% rows rejected)."""


def norm_task(s):
    return re.sub(r"[\s\-]+", "_", str(s).strip().lower())


def _tokens(s):
    try:
        x = float(str(s).replace(",", "").strip())
    except ValueError:
        return None
    if math.isnan(x) or math.isinf(x) or x < 0:
        return None
    return int(round(x))


def _money(s):
    try:
        x = float(str(s).strip())
    except ValueError:
        return None
    return x if (not math.isnan(x) and not math.isinf(x) and x >= 0) else None


def read_table(source):
    if isinstance(source, pd.DataFrame):
        return source.astype(str)
    try:
        return pd.read_csv(source, dtype=str, keep_default_na=False, encoding="utf-8-sig",
                           encoding_errors="replace")
    except FileNotFoundError:
        raise PreprocessError(f"File not found: {source}")
    except (pd.errors.EmptyDataError, pd.errors.ParserError) as e:
        raise PreprocessError(f"Could not read this CSV file: {type(e).__name__}")


def map_columns(columns, column_map=None):
    """Match names ignoring case. column_map = {field: column} comes from the UI dropdown."""
    lower = {str(c).strip().lower(): c for c in columns}
    found = {}
    for field, names in ALIASES.items():
        if column_map and column_map.get(field) in list(columns):
            found[field] = column_map[field]
            continue
        for n in names:
            if n in lower:
                found[field] = lower[n]
                break
    missing = [f for f in ("task_type", "input_tokens", "output_tokens") if f not in found]
    if "tier" not in found and "model" not in found:
        missing.append("model_tier or model_name")
    if missing:
        raise PreprocessError("Missing required column(s): " + ", ".join(missing), missing)
    return found


def make_group(task, tier, ins, outs, costs=None, snippets=None, teams=None):
    """Build one group dict. Used by prepare() and by tests."""
    n = len(ins)
    return {"group_id": f"{task}__{tier}", "task_type": task, "tier": tier, "n": n,
            "ins": list(ins), "outs": list(outs), "costs": list(costs) if costs is not None else [0.0] * n,
            "snippets": snippets or [], "teams": teams or [],
            "status": "OK" if (task in TASKS and n >= TOO_SMALL_ROWS) else
                      ("UNKNOWN_TASK" if task not in TASKS else "TOO_SMALL")}


def _sort_key(g):
    order = list(TASKS)
    t = order.index(g["task_type"]) if g["task_type"] in TASKS else len(order)
    return (t, g["task_type"] if t == len(order) else "", -TIER_RANK[g["tier"]])


def prepare(source, info, column_map=None, focus_team=None, include=None, exclude=None):
    df = read_table(source)
    if len(df) == 0:
        raise PreprocessError("The file has no data rows.")
    col = map_columns(list(df.columns), column_map)
    model_tier = {mid: m["tier"] for mid, m in info["models"].items()}
    model_lower = {mid.lower(): mid for mid in info["models"]}
    ts_all = None
    if "timestamp" in col:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            ts_all = pd.to_datetime(df[col["timestamp"]], errors="coerce", utc=True)

    rejected, reasons, kept, notes = 0, {}, [], []
    examples = []
    all_cost = "cost_usd" in col
    teams_seen, tasks_seen = set(), set()

    def reject(rownum, why):
        nonlocal rejected
        rejected += 1
        reasons[why] = reasons.get(why, 0) + 1
        if len(examples) < 20:
            examples.append({"row": rownum, "reason": why})

    for idx in range(len(df)):
        r = df.iloc[idx]
        rownum = idx + 2                       # +1 header, +1 for 1-based
        task = norm_task(r[col["task_type"]])
        if not task:
            reject(rownum, "task_type is empty"); continue
        i, o = _tokens(r[col["input_tokens"]]), _tokens(r[col["output_tokens"]])
        if i is None or o is None:
            reject(rownum, "input or output tokens missing, negative or not a number"); continue
        tier = None
        if "tier" in col:
            t = str(r[col["tier"]]).strip().lower()
            tier = t if t in TIER_RANK else None
        if tier is None and "model" in col:
            m = model_lower.get(str(r[col["model"]]).strip().lower())
            tier = model_tier.get(m) if m else None
        if tier is None:
            reject(rownum, "unknown model tier or model name"); continue
        cost = _money(r[col["cost_usd"]]) if "cost_usd" in col else None
        if cost is None:
            all_cost = False
            pi, po = price(info["models"][BASE_BY_TIER[tier]], "price_in"), price(info["models"][BASE_BY_TIER[tier]], "price_out")
            cost = row_cost(i, o, pi, po) if pi is not None and po is not None else 0.0
        team = str(r[col["user_team"]]).strip() if "user_team" in col else ""
        snip = re.sub(r"\s+", " ", str(r[col["prompt_snippet"]]))[:200].strip() if "prompt_snippet" in col else ""
        if team:
            teams_seen.add(team)
        tasks_seen.add(task)
        ts = None
        if ts_all is not None and not pd.isna(ts_all.iloc[idx]):
            ts = ts_all.iloc[idx].date()
        kept.append(dict(task=task, tier=tier, i=i, o=o, cost=cost, team=team, snip=snip, ts=ts))

    total = len(df)
    if rejected / total > MAX_REJECT_SHARE:
        raise StopRun(f"Stopped: {rejected} of {total} rows were rejected (more than 50%). "
                      "Fix the file or the column choice and try again.")
    if not kept:
        raise StopRun("Stopped: no usable rows.")

    # filters from typed directions (these are not 'rejected' rows)
    if focus_team:
        if "user_team" in col:
            kept = [k for k in kept if k["team"].lower() == focus_team.lower()]
        else:
            notes.append("Team filter ignored: the file has no user_team column.")
    if include:
        kept = [k for k in kept if k["task"] in set(include)]
    if exclude:
        kept = [k for k in kept if k["task"] not in set(exclude)]
    if not kept:
        raise StopRun("Stopped: the typed filters leave no rows.")

    dates = [k["ts"] for k in kept if k["ts"]]
    days = (max(dates) - min(dates)).days + 1 if dates else None   # both end days counted
    if not dates:
        notes.append("No timestamp: no monthly figure and no budget check.")

    buckets = {}
    for k in kept:
        buckets.setdefault((k["task"], k["tier"]), []).append(k)
    groups = []
    for (task, tier), rows in buckets.items():
        groups.append(make_group(task, tier, [x["i"] for x in rows], [x["o"] for x in rows],
                                 [x["cost"] for x in rows], [x["snip"] for x in rows if x["snip"]],
                                 [x["team"] for x in rows if x["team"]]))
    groups.sort(key=_sort_key)

    by_task = {}
    for k in kept:
        by_task.setdefault(k["task"], []).append(k["o"])
    order = [t for t in TASKS if t in by_task] + sorted(t for t in by_task if t not in TASKS)
    task_stats = {t: {"n": len(by_task[t]), "output_p50": nearest_rank(by_task[t], .5),
                      "output_p95": nearest_rank(by_task[t], .95)} for t in order}
    return {"rows_total": total, "rows_used": len(kept), "rows_rejected": rejected,
            "reject_reasons": reasons, "reject_examples": examples, "days": days,
            "cost_label": "ACTUAL" if all_cost else "ESTIMATED", "groups": groups,
            "task_stats": task_stats, "notes": notes,
            "teams": sorted(teams_seen), "task_types": sorted(tasks_seen)}
