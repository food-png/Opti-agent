import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import type { Group } from '../../src/lib/plan';
import { checkPlan, groupAction, highRiskTicked, recommendedOf, tickableIds, validTicks } from '../../src/lib/approval';

const groups: Group[] = JSON.parse(readFileSync('public/data/example_results.json', 'utf8')).groups;
const INVOICE = 'invoice_data_extraction__premium';
const CONTRACT = 'contract_summarization__premium';

describe('group actions (HA-2, HA-5)', () => {
  it('OK recommendation = auto, WARN = tick, none or VETO = keep', () => {
    const act = Object.fromEntries(groups.map((g) => [g.group_id, groupAction(g)]));
    expect(act).toEqual({
      email_classification__premium: 'auto',
      [INVOICE]: 'tick',
      customer_support_reply__premium: 'auto',
      customer_support_reply__mid: 'auto',
      code_generation__mid: 'auto',
      [CONTRACT]: 'tick',
    });
    expect(groupAction({ group_id: 'x__mid', current_usd: 1, recommended_model_id: null, candidates: [] })).toBe('keep');
    const vetoRec: Group = {
      group_id: 'y__mid', current_usd: 1, recommended_model_id: 'm',
      candidates: [{ model_id: 'm', cost_low: 0.1, cost_high: 0.2, decision: 'VETO' }],
    };
    expect(groupAction(vetoRec)).toBe('keep');
  });
  it('tickable groups are the two high-risk WARN groups', () => {
    expect(tickableIds(groups)).toEqual([INVOICE, CONTRACT]);
    expect(recommendedOf(groups[1])?.model_id).toBe('gpt-6-luna');
  });
  it('validTicks drops OK groups, unknown ids and duplicates', () => {
    expect(validTicks(groups, ['email_classification__premium', 'nope', INVOICE, INVOICE])).toEqual([INVOICE]);
  });
  it('highRiskTicked lists ticked high-risk groups', () => {
    expect(highRiskTicked(groups, [CONTRACT, INVOICE])).toEqual([INVOICE, CONTRACT]);
    expect(highRiskTicked(groups, [])).toEqual([]);
  });
});

describe('plan check and Approve gate (file 03 HA1-HA6, budget 10)', () => {
  it('HA1: budget 10, nothing ticked = Insufficient, Approve disabled, gap about 4.43', () => {
    const r = checkPlan({ groups, ticked: [], budgetUsd: 10, guardRun: true });
    expect(r.totals.low).toBeCloseTo(14.4322, 3);
    expect(r.totals.high).toBeCloseTo(14.4913, 3);
    expect(r.budget.level).toBe('Insufficient');
    expect(r.gate.approveEnabled).toBe(false);
    expect(r.gate.reasonCode).toBe('BUDGET_INSUFFICIENT');
    expect(r.gate.gap).toBeCloseTo(4.43, 2);
  });
  it('HA3: ticking all WARN changes gives 2.73 to 3.50, Sufficient, Approve enabled', () => {
    const r = checkPlan({ groups, ticked: [INVOICE, CONTRACT], budgetUsd: 10, guardRun: true });
    expect(r.totals.low).toBeCloseTo(2.7283, 3);
    expect(r.totals.high).toBeCloseTo(3.504, 3);
    expect(r.budget.level).toBe('Sufficient');
    expect(r.gate.approveEnabled).toBe(true);
  });
  it('HA3: ticking only the invoice group recalculates (budget 5 = Potentially insufficient)', () => {
    const r = checkPlan({ groups, ticked: [INVOICE], budgetUsd: 5, guardRun: true });
    expect(r.totals.low).toBeCloseTo(4.7555, 3);
    expect(r.budget.level).toBe('Potentially insufficient');
    expect(r.gate.approveEnabled).toBe(true);
  });
  it('no budget typed = Budget not given, Approve still allowed', () => {
    const r = checkPlan({ groups, ticked: [], budgetUsd: null, guardRun: true });
    expect(r.budget.level).toBe('Budget not given');
    expect(r.gate.approveEnabled).toBe(true);
  });
  it('HA4: Guard not run blocks Approve', () => {
    const r = checkPlan({ groups, ticked: [INVOICE, CONTRACT], budgetUsd: 10, guardRun: false });
    expect(r.gate.approveEnabled).toBe(false);
    expect(r.gate.reasonCode).toBe('GUARD_NOT_RUN');
  });
  it('ticks that do not belong to a tickable group are ignored', () => {
    const r = checkPlan({ groups, ticked: ['email_classification__premium'], budgetUsd: null, guardRun: true });
    expect(r.ticked).toEqual([]);
    expect(r.totals.low).toBeCloseTo(14.4322, 3);
  });
});
