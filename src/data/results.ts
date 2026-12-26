/**
 * Loads the two data files the dashboard reads (docs/CONTRACT.md).
 *
 * Every field is optional: a missing field is shown as UNKNOWN, and a missing
 * results.json shows a yellow banner instead of crashing the app.
 */

import type { Group } from '../lib/plan';

export interface ResultsMeta {
  data_label?: string;
  model_info_label?: string;
  currency?: string;
  rows_used?: number;
  days?: number;
  analyzer_source?: string;
  period?: string;
  generated_at?: string;
  rows_rejected?: number;
}

export interface PlanBlock {
  current?: number;
  low?: number;
  high?: number;
  if_all_ticked_low?: number;
  if_all_ticked_high?: number;
  budget_usd?: number;
  quota_level?: string;
  decision?: string;
}

export interface Advisor {
  text?: string;
  source?: string;
}

export interface TaskStat {
  n?: number;
  output_p50?: number;
  output_p95?: number;
}

export interface TaskStats {
  label?: string;
  rule?: string;
  tasks?: Record<string, TaskStat>;
}

export interface AgentEvent {
  step?: string;
  agent?: string;
  group_id?: string;
  text?: string;
  decision?: string;
  rule_ids?: string[];
}

export interface CallSummary {
  calls?: number;
  cache_hits?: number;
}

export interface ApprovalRecord {
  status?: string;
  ticked_high_risk?: string[];
  decided_at?: string;
}

export interface Results {
  meta?: ResultsMeta;
  groups?: Group[];
  plan?: PlanBlock;
  approval?: ApprovalRecord;
  task_stats?: TaskStats;
  advisor?: Advisor;
  call_summary?: CallSummary;
  events?: AgentEvent[];
}

/** One fact in model_info.json. The value "UNKNOWN" means the fact is unknown. */
export interface Fact<T> {
  value: T;
  source_url?: string;
  checked_date?: string;
}

export interface ModelInfo {
  model_id: string;
  tier?: string;
  batch?: boolean;
  price_in?: Fact<number | string>;
  price_out?: Fact<number | string>;
  context_window?: Fact<number | string>;
  max_output?: Fact<number | string>;
  reasoning?: Fact<boolean | string>;
  json_mode?: Fact<boolean | string>;
  tool_calling?: Fact<boolean | string>;
  provider_limit_tpm?: Fact<number | string>;
}

export interface ModelInfoFile {
  models?: ModelInfo[];
  fx?: { usd_inr?: Fact<number> };
}

export interface LoadedData {
  results: Results | null;
  modelInfo: ModelInfoFile | null;
  resultsMissing: boolean;
  modelInfoMissing: boolean;
}

const RESULTS_URL = `${import.meta.env.BASE_URL}data/results.json`;
const MODEL_INFO_URL = `${import.meta.env.BASE_URL}data/model_info.json`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

async function load(): Promise<LoadedData> {
  const [results, modelInfo] = await Promise.all([
    fetchJson(RESULTS_URL).catch(() => null),
    fetchJson(MODEL_INFO_URL).catch(() => null),
  ]);
  const resultsOk = isRecord(results);
  const modelInfoOk = isRecord(modelInfo);
  return {
    results: resultsOk ? (results as unknown as Results) : null,
    modelInfo: modelInfoOk ? (modelInfo as unknown as ModelInfoFile) : null,
    resultsMissing: !resultsOk,
    modelInfoMissing: !modelInfoOk,
  };
}

let pending: Promise<LoadedData> | null = null;

/** Load both data files once per page load. Never rejects. */
export function loadData(): Promise<LoadedData> {
  if (pending === null) pending = load();
  return pending;
}
