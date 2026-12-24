/**
 * Money helpers.
 *
 * results.json is in USD (per month). INR is a DISPLAY conversion only and is
 * always ESTIMATED. The rate lives here and nowhere else in the app.
 * Rate: USD/INR 92.3532 (FBIL, 21 Dec 2026, via NSE).
 */

export const USD_TO_INR = 92.3532;

export type Currency = 'USD' | 'INR';

const UNKNOWN = 'UNKNOWN';
const INR_LABEL = ' (ESTIMATED)';

/** Convert a USD amount to INR. Display only: INR values are ESTIMATED. */
export function toInr(usd: number): number {
  return usd * USD_TO_INR;
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** 1234.5 -> "1,234.50" (two decimals, thousands commas, minus sign kept). */
function withThousands(value: number): string {
  const fixed = Math.abs(value).toFixed(2);
  const [whole, cents] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = value < 0 && Number(fixed) !== 0 ? '-' : '';
  return `${sign}${grouped}.${cents}`;
}

/**
 * Format a USD amount for display. Missing or invalid values give "UNKNOWN".
 * INR is converted first and carries the ESTIMATED label unless withLabel is false.
 */
export function formatMoney(
  usd: number | null | undefined,
  currency: Currency,
  withLabel = true,
): string {
  if (!isAmount(usd)) return UNKNOWN;
  if (currency === 'INR') {
    return `\u20B9${withThousands(toInr(usd))}${withLabel ? INR_LABEL : ''}`;
  }
  return `$${withThousands(usd)}`;
}

/**
 * "low to high" in one currency. The INR label is written once, at the end.
 * If either end is missing or invalid the whole range is "UNKNOWN".
 */
export function formatRange(
  low: number | null | undefined,
  high: number | null | undefined,
  currency: Currency,
): string {
  if (!isAmount(low) || !isAmount(high)) return UNKNOWN;
  const from = formatMoney(low, currency, false);
  const to = formatMoney(high, currency, false);
  return `${from} to ${to}${currency === 'INR' ? INR_LABEL : ''}`;
}
