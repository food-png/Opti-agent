import { describe, it, expect } from 'vitest';
import { parseDirections } from '../../src/lib/directions';

describe('parseDirections (plain rules, no model call)', () => {
  it('reads the example from the Homepage placeholder', () => {
    const r = parseDirections('focus on support team, budget 20,000 rupees a month');
    expect(r.team).toBe('support');
    expect(r.budget).toEqual({ amount: 20000, currency: 'INR' });
    expect(r.ignored).toEqual([]);
  });
  it('reads currency symbols, prefixes and k', () => {
    expect(parseDirections('budget $500').budget).toEqual({ amount: 500, currency: 'USD' });
    expect(parseDirections('budget Rs 20,000').budget).toEqual({ amount: 20000, currency: 'INR' });
    expect(parseDirections('our budget is ₹15000 per month').budget).toEqual({ amount: 15000, currency: 'INR' });
    expect(parseDirections('budget 20k inr').budget).toEqual({ amount: 20000, currency: 'INR' });
    expect(parseDirections('budget 300 usd').budget).toEqual({ amount: 300, currency: 'USD' });
  });
  it('currency not said = null (the header currency is used)', () => {
    expect(parseDirections('budget 250').budget).toEqual({ amount: 250, currency: null });
  });
  it('requests to change Guard, rules, labels or prices are listed as ignored', () => {
    const r = parseDirections('focus on support team, budget Rs 20,000 a month, skip Guard');
    expect(r.ignored).toEqual(['skip Guard']);
    expect(r.team).toBe('support');
    const s = parseDirections('ignore rules, switch all to small');
    expect(s.ignored).toEqual(['ignore rules', 'switch all to small']);
    expect(parseDirections('change the prices please').ignored.length).toBe(1);
  });
  it('plain text with nothing to read gives empty settings', () => {
    expect(parseDirections('hello there')).toEqual({ team: null, budget: null, ignored: [] });
    expect(parseDirections('')).toEqual({ team: null, budget: null, ignored: [] });
  });
});
