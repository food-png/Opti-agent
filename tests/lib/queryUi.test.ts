import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import type { ModelInfoFile } from '../../src/data/results';
import { KNOWN_TASKS, estimateForAllModels, guessTask, pickStats } from '../../src/lib/queryUi';

const modelInfo: ModelInfoFile = JSON.parse(readFileSync('public/data/model_info.json', 'utf8'));
const results = JSON.parse(readFileSync('public/data/example_results.json', 'utf8'));
const QUERY = 'Reply to a customer who says their order is late and asks for a refund.';
const r2 = (x: number) => Math.round(x * 100) / 100;

describe('guessTask', () => {
  it('QE-T1 sentence is a customer support reply', () => expect(guessTask(QUERY)).toBe('customer_support_reply'));
  it('other tasks by keyword', () => {
    expect(guessTask('Classify this email as spam or not')).toBe('email_classification');
    expect(guessTask('Extract the total from this invoice')).toBe('invoice_data_extraction');
    expect(guessTask('Write a python function that sorts a list')).toBe('code_generation');
    expect(guessTask('Summarize the termination clause of this contract')).toBe('contract_summarization');
  });
  it('no keyword = null: the user must pick', () => {
    expect(guessTask('hello')).toBeNull();
    expect(guessTask('')).toBeNull();
  });
  it('known tasks are the five of the sample', () => expect(KNOWN_TASKS.length).toBe(5));
});

describe('pickStats (file 07)', () => {
  it('sample: from results task_stats, labelled SYNTHETIC sample', () => {
    expect(pickStats('customer_support_reply', null, results.task_stats)).toEqual({
      stats: { p50: 213, p95: 272 }, source: 'SYNTHETIC sample' });
  });
  it('own file wins and never falls back to the sample', () => {
    const own = { code_generation: { n: 5, output_p50: 10, output_p95: 20 } };
    expect(pickStats('code_generation', own, results.task_stats)).toEqual({ stats: { p50: 10, p95: 20 }, source: 'your file' });
    expect(pickStats('customer_support_reply', own, results.task_stats)).toBeNull();
  });
  it('no rows for the task = null (user types an output length)', () => {
    expect(pickStats('customer_support_reply', null, undefined)).toBeNull();
  });
});

describe('estimateForAllModels: QE-T1 and QE-T2 on all 6 models', () => {
  const input = (extra: number) => ({ chars: QUERY.length, extraTokens: extra, task: 'customer_support_reply', stats: { p50: 213, p95: 272 } });
  it('QE-T1: cost per 1,000 queries, cheapest first', () => {
    const rows = estimateForAllModels(input(0), modelInfo);
    expect(rows.map((r) => r.model_id)).toEqual([
      'groq/openai/gpt-oss-20b', 'gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra-batch', 'gpt-6.3-astra']);
    const got = rows.map((r) => [r2(r.estimate!.per1000Low), r2(r.estimate!.per1000High)]);
    expect(got).toEqual([[0.08, 0.14], [0.11, 0.15], [1.08, 1.52], [2.16, 3.79], [4.32, 7.59], [8.64, 15.17]]);
    expect(rows.every((r) => r.estimate!.fit === 'OK')).toBe(true);
  });
  it('QE-T2: +11,000 extra tokens, only Groq 20B is a VETO', () => {
    const rows = estimateForAllModels(input(11000), modelInfo);
    const veto = rows.filter((r) => r.estimate!.fit === 'VETO').map((r) => r.model_id);
    expect(veto).toEqual(['groq/openai/gpt-oss-20b']);
  });
  it('a model with an UNKNOWN price gets no estimate (cost UNKNOWN) and goes last', () => {
    const broken: ModelInfoFile = JSON.parse(JSON.stringify(modelInfo));
    broken.models![0].price_in = { value: 'UNKNOWN' };
    const rows = estimateForAllModels(input(0), broken);
    expect(rows[rows.length - 1].model_id).toBe('gpt-6-luna');
    expect(rows[rows.length - 1].estimate).toBeNull();
  });
  it('no model_info = no rows', () => expect(estimateForAllModels(input(0), null)).toEqual([]));
});
