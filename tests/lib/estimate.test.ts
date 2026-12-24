import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { estimateQuery, TASK_OVERHEAD, REASONING_SHARE, HIGH_RISK_TASKS } from '../../src/lib/estimate';

const models = JSON.parse(readFileSync('public/data/model_info.json', 'utf8')).models;
const M = (id: string) => models.find((m: any) => m.model_id === id);
const stats = { p50: 213, p95: 272 };
const q = 'Reply to a customer who says their order is late and asks for a refund.';
const r2 = (x: number) => Math.round(x * 100) / 100;
const run = (id: string, extra = 0) => estimateQuery({ chars: q.length, extraTokens: extra, task: 'customer_support_reply', stats }, M(id));

describe('constants', () => {
  it('overheads, reasoning shares and high-risk tasks (file 07)', () => {
    expect(TASK_OVERHEAD).toMatchObject({ email_classification: 100, invoice_data_extraction: 200 });
    expect(REASONING_SHARE).toMatchObject({ customer_support_reply: 0.25, code_generation: 1.0, contract_summarization: 0.5 });
    expect(HIGH_RISK_TASKS.sort()).toEqual(['contract_summarization', 'invoice_data_extraction']);
  });
});
describe('QE-T1 (71 characters, customer_support_reply)', () => {
  it('query is 71 characters', () => expect(q.length).toBe(71));
  it('tokens: input 15 to 24, output low 213', () => {
    const r = run('gpt-6-luna');
    expect(r.inputLow).toBe(15); expect(r.inputHigh).toBe(24); expect(r.outputLow).toBe(213); expect(r.outputHigh).toBe(272);
  });
  it('reasoning true or UNKNOWN adds 68 to output high (0.25 x 272)', () => {
    expect(run('groq/openai/gpt-oss-20b').outputHigh).toBe(340);
    expect(run('gpt-6.2-sol').outputHigh).toBe(340);
    expect(run('gpt-6.1-terra').outputHigh).toBe(272);
  });
  const want: Record<string, [number, number]> = {
    'groq/openai/gpt-oss-20b': [0.08, 0.14], 'gpt-6-luna': [0.11, 0.15], 'gpt-6.1-terra': [1.08, 1.52],
    'gpt-6.2-sol': [2.16, 3.79], 'gpt-6.3-astra-batch': [4.32, 7.59], 'gpt-6.3-astra': [8.64, 15.17] };
  for (const [id, [lo, hi]] of Object.entries(want)) it(`cost per 1,000 queries: ${id}`, () => {
    const r = run(id); expect(r2(r.per1000Low)).toBe(lo); expect(r2(r.per1000High)).toBe(hi); expect(r.fit).toBe('OK');
  });
  it('support reply is not high-risk', () => expect(run('gpt-6-luna').needsHumanCheck).toBe(false));
});
describe('QE-T2 (+11,000 extra tokens)', () => {
  it('only Groq 20B does not fit (VETO)', () => {
    const fits = Object.fromEntries(models.map((m: any) => [m.model_id, run(m.model_id, 11000).fit]));
    expect(fits['groq/openai/gpt-oss-20b']).toBe('VETO');
    expect(Object.values(fits).filter(f => f === 'VETO').length).toBe(1);
  });
});
describe('other tasks', () => {
  it('invoice: overhead 200 on input high, human check, no reasoning share', () => {
    const r = estimateQuery({ chars: 30, extraTokens: 0, task: 'invoice_data_extraction', stats: { p50: 308, p95: 408 } }, M('gpt-6.2-sol'));
    expect(r.inputLow).toBe(6); expect(r.inputHigh).toBe(210); expect(r.outputHigh).toBe(408); expect(r.needsHumanCheck).toBe(true);
  });
  it('contract: reasoning share 0.5 only for reasoning models', () => {
    const s = { p50: 751, p95: 953 };
    expect(estimateQuery({ chars: 30, extraTokens: 0, task: 'contract_summarization', stats: s }, M('gpt-6.2-sol')).outputHigh).toBe(1430);
    expect(estimateQuery({ chars: 30, extraTokens: 0, task: 'contract_summarization', stats: s }, M('gpt-6-luna')).outputHigh).toBe(953);
  });
});
