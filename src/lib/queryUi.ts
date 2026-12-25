/**
 * Helpers for the "Cost a query" box on the Homepage (docs/UI_SPEC.md).
 * No model is called. The typed text stays in the browser.
 */

import type { ModelInfo, ModelInfoFile, TaskStat, TaskStats } from '../data/results';
import type { CostModelFacts } from './costMath';
import { estimateQuery, type ModelFacts, type QueryEstimate, type QueryStats } from './estimate';

/** The five task types of the sample (docs/PROJECT_BRIEF.md). */
export const KNOWN_TASKS: string[] = [
  'email_classification',
  'invoice_data_extraction',
  'customer_support_reply',
  'code_generation',
  'contract_summarization',
];

const TASK_KEYWORDS: Array<[string, RegExp]> = [
  ['email_classification', /\b(e-?mail|inbox|spam|classify|classification|categori[sz]e|label the)\b/gi],
  ['invoice_data_extraction', /\b(invoice|receipt|bill|purchase order|extract)\b/gi],
  ['customer_support_reply', /\b(customer|refund|support|complaint|ticket|reply|apolog\w*)\b/gi],
  ['code_generation', /\b(code|function|python|javascript|typescript|bug|script|program|sql|regex)\b/gi],
  ['contract_summarization', /\b(contract|clause|agreement|nda|legal|summari[sz]e)\b/gi],
];

/**
 * Keyword guess of the task type. The user can always change it.
 * The task with the most keyword hits wins; no hit gives null (user picks).
 */
export function guessTask(text: string): string | null {
  let best: string | null = null;
  let bestHits = 0;
  for (const [task, pattern] of TASK_KEYWORDS) {
    const hits = (text.match(pattern) ?? []).length;
    if (hits > bestHits) {
      best = task;
      bestHits = hits;
    }
  }
  return best;
}

export type StatsSource = 'your file' | 'SYNTHETIC sample' | 'typed by you';

export interface PickedStats {
  stats: QueryStats;
  source: StatsSource;
}

/**
 * Output length for a task (file 07): from the user's own file when one is
 * loaded, else from the SYNTHETIC sample (results.json task_stats).
 * No rows for the task = null: the user must type an expected length.
 */
export function pickStats(
  task: string,
  ownStats: Record<string, TaskStat> | null,
  sampleStats: TaskStats | null | undefined,
): PickedStats | null {
  const fromOwn = ownStats !== null;
  const stat = fromOwn ? ownStats[task] : sampleStats?.tasks?.[task];
  const p50 = stat?.output_p50;
  const p95 = stat?.output_p95;
  if (typeof p50 !== 'number' || typeof p95 !== 'number') return null;
  return { stats: { p50, p95 }, source: fromOwn ? 'your file' : 'SYNTHETIC sample' };
}

export interface QueryRow {
  model_id: string;
  tier: string;
  /** null = a price is UNKNOWN, so no cost is shown (never a made-up number). */
  estimate: QueryEstimate | null;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function numberOrUnknown(fact: { value?: unknown } | null | undefined): number | 'UNKNOWN' {
  const value = fact?.value;
  return isNumber(value) ? value : 'UNKNOWN';
}

/** Read a model_info.json entry as plain facts: a number, true/false, or "UNKNOWN". */
export function toModelFacts(info: ModelInfo): ModelFacts & CostModelFacts {
  const reasoning = info.reasoning?.value;
  return {
    model_id: info.model_id,
    price_in: numberOrUnknown(info.price_in),
    price_out: numberOrUnknown(info.price_out),
    reasoning: reasoning === true || reasoning === false ? reasoning : 'UNKNOWN',
    context_window: numberOrUnknown(info.context_window),
    provider_limit_tpm: numberOrUnknown(info.provider_limit_tpm),
  };
}

/** Estimate one query on every model in model_info.json, cheapest first. */
export function estimateForAllModels(
  input: { chars: number; extraTokens: number; task: string; stats: QueryStats },
  modelInfo: ModelInfoFile | null,
): QueryRow[] {
  const rows: QueryRow[] = (modelInfo?.models ?? []).map((model) => {
    const priced = isNumber(model.price_in?.value) && isNumber(model.price_out?.value);
    return {
      model_id: model.model_id,
      tier: model.tier ?? 'UNKNOWN',
      estimate: priced ? estimateQuery(input, toModelFacts(model)) : null,
    };
  });
  return rows.sort((a, b) => {
    if (a.estimate === null) return b.estimate === null ? 0 : 1;
    if (b.estimate === null) return -1;
    return a.estimate.per1000Low - b.estimate.per1000Low;
  });
}
