/**
 * Query cost estimator ("Cost a query" on the Homepage).
 *
 * A user types a prompt, the app estimates the tokens and the cost per 1,000
 * queries on each model. No model is called: the text is not sent or stored.
 * Every number here is ESTIMATED, and answer quality is NOT TESTED.
 *
 * Token estimates: input low = ceil(chars / 5) + extra tokens; input high =
 * ceil(chars / 3) + extra tokens + the task's overhead. Output low = p50 and
 * output high = p95 plus reasoning tokens when the model may reason.
 */

import { rowCostUsd } from './costMath';

export const QUERIES_PER_BATCH = 1000;
export const HIGH_MULTIPLIER = 1.1;

/** Extra input tokens a task needs on top of the prompt (email, invoice). */
export const TASK_OVERHEAD: Record<string, number> = {
  email_classification: 100,
  invoice_data_extraction: 200,
  customer_support_reply: 0,
  code_generation: 0,
  contract_summarization: 0,
};

/** Share of the output that reasoning tokens can add, per task. */
export const REASONING_SHARE: Record<string, number> = {
  customer_support_reply: 0.25,
  code_generation: 1.0,
  contract_summarization: 0.5,
  email_classification: 0,
  invoice_data_extraction: 0,
};

/** Tasks a human must check before the answer is trusted. */
export const HIGH_RISK_TASKS: string[] = ['contract_summarization', 'invoice_data_extraction'];

export type Fit = 'OK' | 'VETO' | 'UNKNOWN';
export type FitRule = 'CONTEXT_WINDOW' | 'PROVIDER_LIMIT_TPM' | null;

export interface QueryStats {
  p50: number;
  p95: number;
}

export interface QueryInput {
  /** Characters in the typed prompt. */
  chars: number;
  /** Extra context tokens the user adds by hand. */
  extraTokens?: number;
  task: string;
  stats: QueryStats;
}

/** A model fact from model_info.json: either a bare value or {value: ...}. */
type Fact<T> = T | { value: T } | null | undefined;

export interface ModelFacts {
  model_id?: string;
  price_in?: Fact<number | 'UNKNOWN'>;
  price_out?: Fact<number | 'UNKNOWN'>;
  reasoning?: Fact<boolean | 'UNKNOWN'>;
  context_window?: Fact<number | 'UNKNOWN'>;
  provider_limit_tpm?: Fact<number | 'UNKNOWN'>;
}

export interface QueryEstimate {
  modelId: string;
  inputLow: number;
  inputHigh: number;
  outputLow: number;
  outputHigh: number;
  /** input high + output high: what one query needs at worst. */
  needTokens: number;
  contextWindow: number | null;
  providerLimitTpm: number | null;
  /** USD for 1,000 queries, low side. */
  per1000Low: number;
  /** USD for 1,000 queries, high side (x 1.10). */
  per1000High: number;
  fit: Fit;
  fitRule: FitRule;
  needsHumanCheck: boolean;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function factValue<T>(fact: Fact<T>): T | undefined {
  if (fact !== null && typeof fact === 'object') return (fact as { value: T }).value;
  return fact ?? undefined;
}

function factNumber(fact: Fact<number | 'UNKNOWN'>): number {
  const value = factValue(fact);
  return isNumber(value) ? value : NaN;
}

function reasoningShareFor(task: string): number {
  return REASONING_SHARE[task] ?? 0;
}

function taskOverheadFor(task: string): number {
  return TASK_OVERHEAD[task] ?? 0;
}

/**
 * Estimate one task's token counts and the cost of 1,000 queries on one model,
 * with a fit check against the context window and the provider tokens-per-minute
 * limit. Missing or UNKNOWN model facts give UNKNOWN instead of a guess.
 */
export function estimateQuery(input: QueryInput, modelFacts: ModelFacts): QueryEstimate {
  const task = String(input.task ?? '').trim().toLowerCase();
  const chars = isNumber(input.chars) ? input.chars : 0;
  const extraTokens = isNumber(input.extraTokens) ? input.extraTokens : 0;
  const p50 = isNumber(input.stats?.p50) ? input.stats.p50 : 0;
  const p95 = isNumber(input.stats?.p95) ? input.stats.p95 : 0;

  const inputLow = Math.ceil(chars / 5) + extraTokens;
  const inputHigh = Math.ceil(chars / 3) + extraTokens + taskOverheadFor(task);
  const outputLow = p50;

  const reasoning = factValue(modelFacts.reasoning);
  const mayReason = reasoning === true || reasoning === 'UNKNOWN';
  const reasoningShare = reasoningShareFor(task);
  const outputHigh = mayReason && reasoningShare > 0
    ? p95 + Math.ceil(reasoningShare * p95)
    : p95;

  const priceIn = factNumber(modelFacts.price_in);
  const priceOut = factNumber(modelFacts.price_out);
  const per1000Low = rowCostUsd(inputLow, outputLow, priceIn, priceOut) * QUERIES_PER_BATCH;
  const per1000High = rowCostUsd(inputHigh, outputHigh, priceIn, priceOut) * QUERIES_PER_BATCH * HIGH_MULTIPLIER;

  const needTokens = inputHigh + outputHigh;
  const contextWindowValue = factValue(modelFacts.context_window);
  const contextWindow = isNumber(contextWindowValue) ? contextWindowValue : null;
  const tpmValue = factValue(modelFacts.provider_limit_tpm);
  const providerLimitTpm = isNumber(tpmValue) ? tpmValue : null;

  let fit: Fit = 'OK';
  let fitRule: FitRule = null;
  if (!isNumber(needTokens) || contextWindow === null) {
    fit = 'UNKNOWN';
  } else if (needTokens > contextWindow) {
    fit = 'VETO';
    fitRule = 'CONTEXT_WINDOW';
  } else if (providerLimitTpm !== null && needTokens > providerLimitTpm) {
    fit = 'VETO';
    fitRule = 'PROVIDER_LIMIT_TPM';
  }

  return {
    modelId: typeof modelFacts.model_id === 'string' ? modelFacts.model_id : '',
    inputLow,
    inputHigh,
    outputLow,
    outputHigh,
    needTokens,
    contextWindow,
    providerLimitTpm,
    per1000Low,
    per1000High,
    fit,
    fitRule,
    needsHumanCheck: HIGH_RISK_TASKS.includes(task),
  };
}
