import { describe, it, expect } from 'vitest';
import { USD_TO_INR, toInr, formatMoney, formatRange } from '../../src/lib/money';

describe('money', () => {
  it('rate is 92.3532 (FBIL, 21 Dec 2026)', () => expect(USD_TO_INR).toBe(92.3532));
  it('toInr multiplies by the rate', () => expect(toInr(1)).toBeCloseTo(92.3532, 6));
  it('USD format, two decimals', () => {
    expect(formatMoney(0.0105, 'USD')).toBe('$0.01');
    expect(formatMoney(12.3456, 'USD')).toBe('$12.35');
  });
  it('INR format has thousands commas and the ESTIMATED label', () => {
    expect(formatMoney(0.0105, 'INR')).toBe('₹0.97 (ESTIMATED)');
    expect(formatMoney(1000, 'INR')).toBe('₹92,353.20 (ESTIMATED)');
    expect(formatMoney(1000, 'INR', false)).toBe('₹92,353.20');
  });
  it('missing or bad value gives UNKNOWN', () => {
    for (const v of [undefined, null, NaN]) {
      expect(formatMoney(v as any, 'USD')).toBe('UNKNOWN');
      expect(formatMoney(v as any, 'INR')).toBe('UNKNOWN');
    }
  });
  it('ranges convert both ends and label INR once', () => {
    expect(formatRange(14.4322, 14.4913, 'USD')).toBe('$14.43 to $14.49');
    expect(formatRange(14.4322, 14.4913, 'INR')).toBe('₹1,332.86 to ₹1,338.32 (ESTIMATED)');
    expect(formatRange(undefined, 1, 'USD')).toBe('UNKNOWN');
  });
});
