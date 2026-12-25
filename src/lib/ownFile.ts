/**
 * Analysis of a user's own CSV, fully in the browser (docs/PROJECT_BRIEF.md).
 *
 * What runs here: column matching, row checks, cost math, sorting, budget level
 * and the output lengths for the query estimator. What does NOT run here: Guard
 * and Advisor. Every candidate is therefore only an ESTIMATED cost with no
 * OK / WARN / VETO decision, and the plan can never be approved.
 */

import type { ModelInfo, ModelInfoFile, TaskStat } from '../data/results';
import { daysSpan, groupCostRange, monthly, rowCostUsd } from './costMath';
import {
  groupRows,
  mapColumns,
  parseCsv,
  validateRows,
  type AcceptedRow,
  type ColumnKey,
  type ColumnMapping,
} from './csvMap';
import { HIGH_RISK_TASKS, REASONING_SHARE, TASK_OVERHEAD } from './estimate';
import { savingPercent, type SavingRange } from './labels';
import { KNOWN_TASKS, toModelFacts } from './queryUi';

/** Groups below this many rows are TOO_SMALL (threshold set by the Python engine). */
export const MIN_ROWS = 30;

const TIER_RANK: Record<string, number> = { small: 0, mid: 1, premium: 2 };

/** Reference model per tier when a file has no cost_usd (our tier choice, model_info.json). */
export const BASELINE_MODEL_BY_TIER: Record<string, string> = {
  small: 'gpt-6-luna',
  mid: 'gpt-6.2-sol',
  premium: 'gpt-6.3-astra',
};

export interface OwnCandidate {
  model_id: string;
  tier: string;
  cost_low: number;
  cost_high: number;
}

export interface OwnGroup {
  group_id: string;
  task_type: string;
  current_tier: string;
  n: number;
  status: 'OK' | 'TOO_SMALL';
  /** Unknown task type: keep current. */
  low_confidence: boolean;
  high_risk: boolean;
  current: number | null;
  current_label: 'ACTUAL' | 'ESTIMATED' | 'UNKNOWN';
  candidates: OwnCandidate[];
  /**
   * Cheapest candidate whose HIGH cost is below current. NOT checked by Guard, so
   * it is not a recommendation. High-risk groups never get one (null = keep current).
   */
  best: OwnCandidate | null;
  saving: SavingRange | null;
  possible_saving: number;
}

export interface OwnTotals {
  current: number | null;
  plan_low: number | null;
  plan_high: number | null;
}

export interface ReasonCount {
  reason: string;
  count: number;
}

export type OwnAnalysis =
  | { status: 'needs_mapping'; headers: string[]; missing: string[]; mapping: ColumnMapping }
  | { status: 'stopped'; message: string; rows_total: number; rows_rejected: number; reasons: ReasonCount[] }
  | {
      status: 'ok';
      rows_total: number;
      rows_used: number;
      rows_rejected: number;
      reasons: ReasonCount[];
      rows_analysed: number;
      days: number | null;
      /** false = no timestamp: costs are for the whole file, no budget check. */
      monthly: boolean;
      groups: OwnGroup[];
      totals: OwnTotals;
      taskStats: Record<string, TaskStat>;
      mapping: ColumnMapping;
      notes: string[];
    };

export interface OwnFileInput {
  text: string;
  /** Columns the user picked from a dropdown (replaces the automatic match). */
  mappingOverride?: ColumnMapping;
  modelInfo: ModelInfoFile | null;
  minRows?: number;
  /** Keep only rows whose user_team contains this text (needs a user_team column). */
  team?: string | null;
}

interface PricedModel {
  info: ModelInfo;
  model_id: string;
  tier: string;
  price_in: number;
  price_out: number;
}

function factNumber(fact: { value?: unknown } | null | undefined): number | null {
  const value = fact?.value;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function pricedModels(modelInfo: ModelInfoFile | null): PricedModel[] {
  const out: PricedModel[] = [];
  for (const info of modelInfo?.models ?? []) {
    const priceIn = factNumber(info.price_in);
    const priceOut = factNumber(info.price_out);
    if (priceIn === null || priceOut === null || info.tier === undefined || !(info.tier in TIER_RANK)) continue;
    out.push({ info, model_id: info.model_id, tier: info.tier, price_in: priceIn, price_out: priceOut });
  }
  return out;
}

function missingOf(mapping: ColumnMapping): string[] {
  const missing: string[] = [];
  if (!mapping.task_type) missing.push('task_type');
  if (!mapping.model_tier && !mapping.model_name) missing.push('model');
  if (!mapping.input_tokens) missing.push('input_tokens');
  if (!mapping.output_tokens) missing.push('output_tokens');
  return missing;
}

function reasonCounts(reasons: string[]): ReasonCount[] {
  const counts = new Map<string, number>();
  for (const reason of reasons) {
    const key = reason.replace(/"[^"]*"/g, '"..."');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}

/** Nearest rank: the value at position ceil(p x n) of the sorted list. */
function nearestRank(sorted: number[], p: number): number {
  const rank = Math.ceil(p * sorted.length);
  return sorted[Math.max(0, rank - 1)];
}

function buildTaskStats(rows: AcceptedRow[]): Record<string, TaskStat> {
  const byTask = new Map<string, number[]>();
  for (const row of rows) {
    const list = byTask.get(row.task_type) ?? [];
    list.push(row.output_tokens);
    byTask.set(row.task_type, list);
  }
  const stats: Record<string, TaskStat> = {};
  for (const [task, values] of byTask) {
    const sorted = [...values].sort((a, b) => a - b);
    stats[task] = { n: sorted.length, output_p50: nearestRank(sorted, 0.5), output_p95: nearestRank(sorted, 0.95) };
  }
  return stats;
}

function groupKey(row: AcceptedRow): string {
  return `${row.task_type}__${row.model_tier ?? row.model_id ?? 'UNKNOWN'}`;
}

export function analyzeOwnFile(input: OwnFileInput): OwnAnalysis {
  const minRows = input.minRows ?? MIN_ROWS;
  const table = parseCsv(input.text);
  const auto = mapColumns(table.headers);
  const mapping: ColumnMapping = { ...auto.mapping };
  for (const [key, header] of Object.entries(input.mappingOverride ?? {})) {
    if (header) mapping[key as ColumnKey] = header;
  }

  const missing = missingOf(mapping);
  if (table.headers.length > 0 && missing.length > 0) {
    return { status: 'needs_mapping', headers: table.headers, missing, mapping };
  }
  if (table.rows.length === 0) {
    return {
      status: 'stopped',
      message: 'The file has no data rows. Upload a CSV with a header row and at least one row.',
      rows_total: 0,
      rows_rejected: 0,
      reasons: [],
    };
  }

  const priced = pricedModels(input.modelInfo);
  const knownIds = (input.modelInfo?.models ?? []).map((m) => m.model_id);
  const validation = validateRows(table.rows, mapping, knownIds);
  const reasons = reasonCounts(validation.rejected.map((r) => r.reason));
  if (validation.stop) {
    return {
      status: 'stopped',
      message: validation.message,
      rows_total: validation.total,
      rows_rejected: validation.rejected.length,
      reasons,
    };
  }

  const notes: string[] = [];
  let rows = validation.accepted;
  const rowsUsed = rows.length;
  const teamFilter = (input.team ?? '').trim().toLowerCase();
  if (teamFilter !== '') {
    if (mapping.user_team) {
      rows = rows.filter((r) => (r.user_team ?? '').toLowerCase().includes(teamFilter));
      notes.push(`Team filter: only rows of the "${teamFilter}" team (${rows.length} rows).`);
    } else {
      notes.push('Team filter ignored: the file has no user_team column.');
    }
  }

  const days = daysSpan(rows.map((r) => r.timestamp));
  const isMonthly = days !== null;
  if (!isMonthly) notes.push('No timestamp column: costs are for the whole file. No monthly figure and no budget check.');
  if (!mapping.cost_usd) notes.push('No cost_usd column: current cost is ESTIMATED from the reference model of each tier.');
  if (priced.length === 0) notes.push('model_info.json prices are UNKNOWN: no candidate cost can be shown.');

  const rowsByGroup = new Map<string, AcceptedRow[]>();
  for (const row of rows) {
    const list = rowsByGroup.get(groupKey(row)) ?? [];
    list.push(row);
    rowsByGroup.set(groupKey(row), list);
  }

  const groups: OwnGroup[] = groupRows(rows, minRows).map((g) => {
    const groupRowsList = rowsByGroup.get(g.group_id) ?? [];
    const isTier = g.model in TIER_RANK;
    const ref = isTier
      ? priced.find((m) => m.model_id === BASELINE_MODEL_BY_TIER[g.model])
      : priced.find((m) => m.model_id === g.model);
    const currentTier = isTier ? g.model : (ref?.tier ?? 'UNKNOWN');

    let current: number | null = null;
    let label: OwnGroup['current_label'] = 'UNKNOWN';
    if (groupRowsList.every((r) => r.cost_usd !== null)) {
      current = monthly(groupRowsList.reduce((sum, r) => sum + (r.cost_usd ?? 0), 0), days);
      label = 'ACTUAL';
    } else if (ref) {
      current = monthly(
        groupRowsList.reduce((sum, r) => sum + rowCostUsd(r.input_tokens, r.output_tokens, ref.price_in, ref.price_out), 0),
        days,
      );
      label = 'ESTIMATED';
    }

    const knownTask = KNOWN_TASKS.includes(g.task_type);
    let candidates: OwnCandidate[] = [];
    if (g.status === 'OK' && knownTask && ref) {
      const rank = TIER_RANK[ref.tier];
      candidates = priced
        .filter((m) => TIER_RANK[m.tier] <= rank && m.model_id !== ref.model_id && m.price_out < ref.price_out)
        .map((m) => {
          const range = groupCostRange(groupRowsList, toModelFacts(m.info), {
            overhead: TASK_OVERHEAD[g.task_type] ?? 0,
            reasoningShare: REASONING_SHARE[g.task_type] ?? 0,
          });
          return {
            model_id: m.model_id,
            tier: m.tier,
            cost_low: monthly(range.low, days),
            cost_high: monthly(range.high, days),
          };
        })
        .sort((a, b) => a.cost_high - b.cost_high);
    }

    const highRisk = HIGH_RISK_TASKS.includes(g.task_type);
    const best = current !== null && !highRisk ? (candidates.find((c) => c.cost_high < current) ?? null) : null;
    return {
      group_id: g.group_id,
      task_type: g.task_type,
      current_tier: currentTier,
      n: g.n,
      status: g.status,
      low_confidence: !knownTask,
      high_risk: highRisk,
      current,
      current_label: label,
      candidates,
      best,
      saving: best && current !== null ? savingPercent(current, best.cost_low, best.cost_high) : null,
      possible_saving: best && current !== null ? current - best.cost_high : 0,
    };
  });

  const allKnown = groups.length > 0 && groups.every((g) => g.current !== null);
  const totals: OwnTotals = allKnown
    ? {
        current: groups.reduce((s, g) => s + (g.current ?? 0), 0),
        plan_low: groups.reduce((s, g) => s + (g.best ? g.best.cost_low : (g.current ?? 0)), 0),
        plan_high: groups.reduce((s, g) => s + (g.best ? g.best.cost_high : (g.current ?? 0)), 0),
      }
    : { current: null, plan_low: null, plan_high: null };

  if (groups.some((g) => g.status === 'TOO_SMALL')) {
    notes.push(`Groups with fewer than ${minRows} rows are TOO_SMALL: not analysed, they keep current.`);
  }
  if (groups.some((g) => g.low_confidence)) {
    notes.push('Unknown task type: keep current, LOW_CONFIDENCE.');
  }

  return {
    status: 'ok',
    rows_total: validation.total,
    rows_used: rowsUsed,
    rows_rejected: validation.rejected.length,
    reasons,
    rows_analysed: rows.length,
    days,
    monthly: isMonthly,
    groups,
    totals,
    taskStats: buildTaskStats(validation.accepted),
    mapping,
    notes,
  };
}
