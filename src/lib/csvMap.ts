/**
 * CSV reading, column mapping, row validation and grouping for an own log file.
 *
 * Everything here is deterministic: no LLM, no guessing. A column is mapped only
 * when its header (ignoring case and spaces at the ends) matches a known alias.
 * Numbers in an accepted row are real numbers, and a column that is not in the
 * file gives null, so the UI can show UNKNOWN.
 */

export interface CsvTable {
  headers: string[];
  rows: Array<Record<string, string>>;
}

export type ColumnKey =
  | 'task_type'
  | 'model_tier'
  | 'model_name'
  | 'input_tokens'
  | 'output_tokens'
  | 'cost_usd'
  | 'timestamp'
  | 'latency_sec'
  | 'user_team'
  | 'prompt_snippet';

export type ColumnMapping = Partial<Record<ColumnKey, string>>;

export interface MappedColumns {
  mapping: ColumnMapping;
  /** Required columns still not matched. "model" means tier OR model name. */
  missing: string[];
}

export interface AcceptedRow {
  task_type: string;
  model_tier: string | null;
  /** Canonical model id from the known list (model_name files), else null. */
  model_id: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number | null;
  timestamp: string | null;
  latency_sec: number | null;
  user_team: string | null;
  prompt_snippet: string | null;
}

export interface RejectedRow {
  /** 0-based index of the row in the uploaded file (header excluded). */
  index: number;
  reason: string;
  row: Record<string, string>;
}

export interface ValidationResult {
  accepted: AcceptedRow[];
  rejected: RejectedRow[];
  /** True when more than half of the rows were rejected: stop and show message. */
  stop: boolean;
  message: string;
  total: number;
}

export interface RowGroup {
  group_id: string;
  task_type: string;
  /** The tier or the model id that ends the group id. */
  model: string;
  n: number;
  status: 'OK' | 'TOO_SMALL';
}

export const TIERS = ['small', 'mid', 'premium'];

/** Alias order is the priority order when a file carries more than one name. */
const COLUMN_ALIASES: Record<ColumnKey, string[]> = {
  task_type: ['task_type', 'task', 'use_case', 'feature'],
  model_tier: ['model_tier', 'tier'],
  model_name: ['model_name', 'model'],
  input_tokens: ['input_tokens', 'prompt_tokens', 'tokens_in'],
  output_tokens: ['output_tokens', 'completion_tokens', 'tokens_out'],
  cost_usd: ['cost_usd'],
  timestamp: ['timestamp'],
  latency_sec: ['latency_sec'],
  user_team: ['user_team'],
  prompt_snippet: ['prompt_snippet'],
};

const REJECT_STOP_SHARE = 0.5;

function normaliseHeader(header: string): string {
  return header.trim().toLowerCase();
}

function isBlankRecord(record: string[]): boolean {
  return record.length === 0 || record.every((field) => field.trim() === '');
}

/** Split the file into records, honouring quotes, doubled quotes and CRLF. */
function parseRecords(text: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let index = 0;

  while (index < source.length) {
    const char = source[index];

    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      index += 1;
      continue;
    }

    if (char === ',') {
      record.push(field);
      field = '';
      index += 1;
      continue;
    }

    if (char === '\r' || char === '\n') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  return records;
}

/**
 * Read CSV text into headers plus row objects keyed by the real header text.
 * Handles CRLF and LF, quoted fields, commas inside quotes and doubled quotes.
 * Blank lines are skipped.
 */
export function parseCsv(text: string): CsvTable {
  const records = parseRecords(typeof text === 'string' ? text : '').filter((r) => !isBlankRecord(r));
  if (records.length === 0) return { headers: [], rows: [] };

  const [headerRecord, ...dataRecords] = records;
  const headers = headerRecord.map((header) => header.trim());

  const rows = dataRecords.map((record) => {
    const row: Record<string, string> = {};
    headers.forEach((header, column) => {
      row[header] = record[column] ?? '';
    });
    return row;
  });

  return { headers, rows };
}

function findHeader(headers: string[], aliases: string[]): string | undefined {
  const normalised = headers.map((header) => normaliseHeader(header));
  for (const alias of aliases) {
    const position = normalised.indexOf(alias);
    if (position !== -1) return headers[position];
  }
  return undefined;
}

/**
 * Match the file's headers to the columns the app needs.
 * Names are compared ignoring case and spaces at the ends; the value returned is
 * the real header text from the file. No guessing.
 */
export function mapColumns(headers: string[]): MappedColumns {
  const mapping: ColumnMapping = {};
  for (const key of Object.keys(COLUMN_ALIASES) as ColumnKey[]) {
    const header = findHeader(headers ?? [], COLUMN_ALIASES[key]);
    if (header !== undefined) mapping[key] = header;
  }

  const missing: string[] = [];
  if (!mapping.task_type) missing.push('task_type');
  if (!mapping.model_tier && !mapping.model_name) missing.push('model');
  if (!mapping.input_tokens) missing.push('input_tokens');
  if (!mapping.output_tokens) missing.push('output_tokens');

  return { mapping, missing };
}

function text(row: Record<string, string>, header: string | undefined): string {
  if (!header) return '';
  const value = row[header];
  return value === undefined || value === null ? '' : String(value).trim();
}

function tokenNumber(value: string): number | null {
  if (value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function optionalNumber(value: string): number | null {
  if (value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function optionalText(value: string): string | null {
  return value === '' ? null : value;
}

type ParsedRow =
  | { ok: false; reason: string }
  | { ok: true; tier: string | null; modelId: string | null; input: number; output: number };

/** Read one row: a reason it cannot be used, or the values as real numbers. */
function parseRow(
  row: Record<string, string>,
  mapping: ColumnMapping,
  knownModelIds: string[],
): ParsedRow {
  let tier: string | null = null;
  let modelId: string | null = null;

  if (mapping.model_tier) {
    const raw = text(row, mapping.model_tier);
    tier = raw.toLowerCase();
    if (!TIERS.includes(tier)) {
      return { ok: false, reason: `unknown model tier "${raw}": use small, mid or premium` };
    }
  }

  if (mapping.model_name) {
    const raw = text(row, mapping.model_name);
    const match = knownModelIds.find((id) => id.toLowerCase() === raw.toLowerCase());
    if (!match) {
      return { ok: false, reason: `unknown model "${raw}": not in model_info.json` };
    }
    modelId = match;
  }

  const input = tokenNumber(text(row, mapping.input_tokens));
  if (input === null) {
    return {
      ok: false,
      reason: `input_tokens is not a number (missing, text or negative): "${text(row, mapping.input_tokens)}"`,
    };
  }

  const output = tokenNumber(text(row, mapping.output_tokens));
  if (output === null) {
    return {
      ok: false,
      reason: `output_tokens is not a number (missing, text or negative): "${text(row, mapping.output_tokens)}"`,
    };
  }

  return { ok: true, tier, modelId, input, output };
}

/**
 * Check every row and keep the usable ones as numbers.
 * Rejects a bad tier (reason mentions "tier"), an unknown model name (reason
 * mentions "model") and a token that is missing, text or negative (reason
 * mentions "number"). More than half rejected = stop with a message; exactly
 * half continues.
 */
export function validateRows(
  rows: Array<Record<string, string>>,
  mapping: ColumnMapping,
  knownModelIds: string[],
): ValidationResult {
  const accepted: AcceptedRow[] = [];
  const rejected: RejectedRow[] = [];
  const source = rows ?? [];
  const known = knownModelIds ?? [];

  source.forEach((row, index) => {
    const parsed = parseRow(row, mapping, known);
    if (!parsed.ok) {
      rejected.push({ index, reason: parsed.reason, row });
      return;
    }

    accepted.push({
      task_type: text(row, mapping.task_type),
      model_tier: parsed.tier,
      model_id: parsed.modelId,
      input_tokens: parsed.input,
      output_tokens: parsed.output,
      cost_usd: mapping.cost_usd ? optionalNumber(text(row, mapping.cost_usd)) : null,
      timestamp: mapping.timestamp ? optionalText(text(row, mapping.timestamp)) : null,
      latency_sec: mapping.latency_sec ? optionalNumber(text(row, mapping.latency_sec)) : null,
      user_team: mapping.user_team ? optionalText(text(row, mapping.user_team)) : null,
      prompt_snippet: mapping.prompt_snippet ? optionalText(text(row, mapping.prompt_snippet)) : null,
    });
  });

  const total = source.length;
  const stop = total > 0 && rejected.length / total > REJECT_STOP_SHARE;
  const message = stop
    ? `${rejected.length} of ${total} rows were rejected (more than half). Check the column mapping or upload a different file.`
    : '';

  return { accepted, rejected, stop, message, total };
}

/**
 * Group accepted rows by task_type + "__" + (tier or model id).
 * n = number of rows; a group below minRows is TOO_SMALL, otherwise OK.
 */
export function groupRows(accepted: AcceptedRow[], minRows: number): RowGroup[] {
  const groups = new Map<string, RowGroup>();

  for (const row of accepted ?? []) {
    const model = row.model_tier ?? row.model_id ?? 'UNKNOWN';
    const groupId = `${row.task_type}__${model}`;
    const existing = groups.get(groupId);
    if (existing) {
      existing.n += 1;
      continue;
    }
    groups.set(groupId, { group_id: groupId, task_type: row.task_type, model, n: 1, status: 'OK' });
  }

  for (const group of groups.values()) {
    group.status = group.n < minRows ? 'TOO_SMALL' : 'OK';
  }

  return [...groups.values()];
}
