/**
 * Cost math for AI usage rows.
 *
 * Prices are USD per 1,000,000 tokens. Every number here is ESTIMATED except
 * the "low" side of a range, which is exactly the logged tokens at list price.
 * Anything that cannot be computed becomes NaN, so money.ts shows UNKNOWN
 * instead of a made-up number.
 */

export interface TokenRow {
  input_tokens: number | string | null | undefined;
  output_tokens: number | string | null | undefined;
}

/** A model fact from model_info.json: either a bare value or {value: ...}. */
type Fact<T> = T | { value: T } | null | undefined;

export interface CostModelFacts {
  price_in: Fact<number | 'UNKNOWN'>;
  price_out: Fact<number | 'UNKNOWN'>;
  reasoning?: Fact<boolean | 'UNKNOWN'>;
}

export interface GroupCostOptions {
  /** Extra input tokens added to every row in the HIGH case only (task overhead). */
  overhead?: number;
  /** Share of the output that reasoning tokens can add (0 when the task has none). */
  reasoningShare?: number;
}

export interface CostRange {
  /** Sum of the row costs at the logged token counts. */
  low: number;
  /** Sum with overhead + reasoning tokens added, times 1.10. */
  high: number;
}

const TOKENS_PER_MILLION = 1_000_000;
const HIGH_MULTIPLIER = 1.1;
const DAY_MS = 86_400_000;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Read a model fact that may be wrapped as {value: ...} (model_info.json shape). */
function factValue<T>(fact: Fact<T>): T | undefined {
  if (fact !== null && typeof fact === 'object') return (fact as { value: T }).value;
  return fact ?? undefined;
}

function numberOrNaN(value: unknown): number {
  if (isNumber(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return NaN;
}

/** Cost of one row in USD: (input x price_in + output x price_out) / 1,000,000. */
export function rowCostUsd(
  inTok: number | string | null | undefined,
  outTok: number | string | null | undefined,
  pricePerMIn: number | string | null | undefined,
  pricePerMOut: number | string | null | undefined,
): number {
  const input = numberOrNaN(inTok);
  const output = numberOrNaN(outTok);
  const priceIn = numberOrNaN(pricePerMIn);
  const priceOut = numberOrNaN(pricePerMOut);
  return (input * priceIn + output * priceOut) / TOKENS_PER_MILLION;
}

/** Day index of a timestamp's date part (first 10 characters), or null. */
function dayIndex(timestamp: string | null | undefined): number | null {
  if (typeof timestamp !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(timestamp.slice(0, 10));
  if (!match) return null;
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(utc) ? Math.round(utc / DAY_MS) : null;
}

/**
 * Calendar days from the first to the last date, BOTH counted.
 * Only the date part of each timestamp is used. No usable date gives null.
 */
export function daysSpan(timestamps: Array<string | null | undefined>): number | null {
  let first: number | null = null;
  let last: number | null = null;
  for (const timestamp of timestamps) {
    const day = dayIndex(timestamp);
    if (day === null) continue;
    if (first === null || day < first) first = day;
    if (last === null || day > last) last = day;
  }
  if (first === null || last === null) return null;
  return last - first + 1;
}

/**
 * Monthly total = total x 30 / days.
 * A missing or non-positive day count returns the total unscaled (no crash).
 */
export function monthly(total: number, days: number | null | undefined): number {
  const amount = isNumber(total) ? total : 0;
  if (!isNumber(days) || days <= 0) return amount;
  return (amount * 30) / days;
}

/** Reasoning tokens a row can add: ceil(share x output) unless reasoning is false. */
function reasoningTokens(output: number, share: number, reasoning: boolean | 'UNKNOWN' | undefined): number {
  const mayReason = reasoning === true || reasoning === 'UNKNOWN' || reasoning === undefined;
  if (!mayReason || !isNumber(share) || share <= 0) return 0;
  return Math.ceil(share * output);
}

/**
 * Cost range for a group of rows on one model.
 * low  = sum of the row costs.
 * high = sum of (input + overhead) x price_in + (output + reasoning) x price_out,
 *        then x 1.10.
 * R = ceil(reasoningShare x output) when reasoning is true or "UNKNOWN";
 * R = 0 only when reasoning is false.
 */
export function groupCostRange(
  rows: TokenRow[],
  model: CostModelFacts,
  opts: GroupCostOptions = {},
): CostRange {
  const priceIn = numberOrNaN(factValue(model.price_in));
  const priceOut = numberOrNaN(factValue(model.price_out));
  const reasoning = factValue(model.reasoning) as boolean | 'UNKNOWN' | undefined;
  const overhead = isNumber(opts.overhead) ? opts.overhead : 0;
  const share = isNumber(opts.reasoningShare) ? opts.reasoningShare : 0;

  let low = 0;
  let high = 0;

  for (const row of rows) {
    const input = numberOrNaN(row.input_tokens);
    const output = numberOrNaN(row.output_tokens);

    low += (input * priceIn + output * priceOut) / TOKENS_PER_MILLION;

    const highInput = input + overhead;
    const highOutput = output + reasoningTokens(output, share, reasoning);
    high += (highInput * priceIn + highOutput * priceOut) / TOKENS_PER_MILLION;
  }

  return { low, high: high * HIGH_MULTIPLIER };
}
