import { describe, it, expect } from 'vitest';
import { rowCostUsd, daysSpan, monthly, groupCostRange } from '../../src/lib/costMath';

describe('costMath', () => {
  it('1200 in / 300 out on gpt-6-luna = 0.00027', () => expect(rowCostUsd(1200, 300, 0.1, 0.5)).toBeCloseTo(0.00027, 8));
  it('daysSpan counts first and last day', () => {
    expect(daysSpan(['2026-11-01T01:19:00', '2026-11-30T23:57:00'])).toBe(30);
    expect(daysSpan(['2026-11-30T23:57:00', '2026-11-01T01:19:00'])).toBe(30);
    expect(daysSpan(['2026-11-05T01:00:00', '2026-11-05T23:00:00'])).toBe(1);
    expect(daysSpan([])).toBeNull();
  });
  it('monthly = total x 30 / days', () => {
    expect(monthly(22.4211, 30)).toBeCloseTo(22.4211, 6);
    expect(monthly(10, 15)).toBeCloseTo(20, 6);
  });
  const rows = [{ input_tokens: 1200, output_tokens: 300 }];
  const luna = { price_in: 0.1, price_out: 0.5, reasoning: false as const };
  it('low and high (high = x1.10)', () => {
    const r = groupCostRange(rows, luna, { overhead: 0, reasoningShare: 0.25 });
    expect(r.low).toBeCloseTo(0.00027, 8); expect(r.high).toBeCloseTo(0.000297, 8);
  });
  it('reasoning true or UNKNOWN adds ceil(share x out) to output', () => {
    for (const reasoning of [true, 'UNKNOWN'] as const) {
      const r = groupCostRange(rows, { ...luna, reasoning }, { overhead: 0, reasoningShare: 0.25 });
      expect(r.high).toBeCloseTo(0.00033825, 8);
    }
  });
  it('overhead is added to input in the high case only', () => {
    const r = groupCostRange([{ input_tokens: 1000, output_tokens: 100 }], luna, { overhead: 200, reasoningShare: 0 });
    expect(r.low).toBeCloseTo(0.00015, 8); expect(r.high).toBeCloseTo(0.000187, 8);
  });
});
