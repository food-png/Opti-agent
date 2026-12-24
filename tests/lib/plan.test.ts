import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { groupTask, groupTier, planTotals, budgetLevel, countDecisions, canSelect, approvalState, resetApproval } from '../../src/lib/plan';

const res = JSON.parse(readFileSync('public/data/example_results.json', 'utf8'));
const groups = res.groups;
const WARN_IDS = ['invoice_data_extraction__premium', 'contract_summarization__premium'];

describe('group id helpers', () => {
  it('splits task and tier', () => {
    expect(groupTask('email_classification__premium')).toBe('email_classification');
    expect(groupTier('customer_support_reply__mid')).toBe('mid');
  });
});
describe('countDecisions', () => {
  it('example file has OK 7, WARN 10, VETO 9', () => expect(countDecisions(groups)).toEqual({ OK: 7, WARN: 10, VETO: 9 }));
});
describe('planTotals', () => {
  it('no ticks: only OK changes', () => {
    const t = planTotals(groups, []);
    expect(t.current).toBeCloseTo(22.4211, 3);
    expect(t.low).toBeCloseTo(14.4322, 3);
    expect(t.high).toBeCloseTo(14.4913, 3);
  });
  it('all WARN groups ticked', () => {
    const t = planTotals(groups, WARN_IDS);
    expect(t.low).toBeCloseTo(2.7283, 3);
    expect(t.high).toBeCloseTo(3.504, 3);
  });
  it('ticking only the invoice group', () => {
    const t = planTotals(groups, ['invoice_data_extraction__premium']);
    expect(t.low).toBeCloseTo(4.7555, 3);
    expect(t.high).toBeCloseTo(4.8365, 3);
  });
  it('ticking an OK group changes nothing', () => {
    const a = planTotals(groups, []), b = planTotals(groups, ['email_classification__premium']);
    expect(b.low).toBeCloseTo(a.low, 6);
  });
  it('no recommendation or VETO recommendation keeps current', () => {
    const g = [
      { group_id: 'a__premium', current_usd: 5, recommended_model_id: null, candidates: [] },
      { group_id: 'b__premium', current_usd: 7, recommended_model_id: 'x', candidates: [{ model_id: 'x', cost_low: 1, cost_high: 2, decision: 'VETO' }] },
    ];
    const t = planTotals(g, ['a__premium', 'b__premium']);
    expect(t.low).toBe(12); expect(t.high).toBe(12);
  });
});
describe('budgetLevel (GR-Q1, buffer 20%)', () => {
  const only = planTotals(groups, []), all = planTotals(groups, WARN_IDS);
  it('no budget', () => {
    for (const b of [null, undefined]) expect(budgetLevel(b as any, only.low, only.high)).toEqual({ level: 'Budget not given', gap: null });
  });
  it('HA tests on the example', () => {
    const a = budgetLevel(10, only.low, only.high);
    expect(a.level).toBe('Insufficient'); expect(a.gap).toBeCloseTo(4.432, 2);
    expect(budgetLevel(10, all.low, all.high).level).toBe('Sufficient');
    expect(budgetLevel(20, only.low, only.high).level).toBe('Sufficient');
    expect(budgetLevel(15, only.low, only.high).level).toBe('Potentially insufficient');
    expect(budgetLevel(14.45, only.low, only.high).level).toBe('High risk');
  });
  it('boundaries', () => {
    expect(budgetLevel(10, 5, 8).level).toBe('Sufficient');
    expect(budgetLevel(10, 5, 8.01).level).toBe('Potentially insufficient');
    expect(budgetLevel(10, 5, 10).level).toBe('Potentially insufficient');
    expect(budgetLevel(10, 5, 10.01).level).toBe('High risk');
    expect(budgetLevel(10, 10, 12).level).toBe('High risk');
    expect(budgetLevel(10, 10.01, 12).level).toBe('Insufficient');
  });
});
describe('approval rules', () => {
  it('HA-5 VETO can never be selected', () => {
    expect(canSelect({ decision: 'VETO' })).toBe(false);
    expect(canSelect({ decision: 'WARN' })).toBe(true);
    expect(canSelect({ decision: 'OK' })).toBe(true);
  });
  it('HA-4 Approve disabled when plan Insufficient or Guard not run', () => {
    expect(approvalState({ planLevel: 'Insufficient', guardRun: true, gap: 4.43 })).toEqual({ approveEnabled: false, reasonCode: 'BUDGET_INSUFFICIENT', gap: 4.43 });
    expect(approvalState({ planLevel: 'Sufficient', guardRun: false }).reasonCode).toBe('GUARD_NOT_RUN');
    expect(approvalState({ planLevel: 'Sufficient', guardRun: false }).approveEnabled).toBe(false);
    expect(approvalState({ planLevel: 'Sufficient', guardRun: true })).toEqual({ approveEnabled: true, reasonCode: null, gap: null });
    expect(approvalState({ planLevel: 'Budget not given', guardRun: true }).approveEnabled).toBe(true);
  });
  it('HA-6 reset gives PENDING and no ticks', () => expect(resetApproval()).toEqual({ status: 'PENDING', ticked_high_risk: [] }));
});
