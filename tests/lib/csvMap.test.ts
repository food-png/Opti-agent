import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseCsv, mapColumns, validateRows, groupRows } from '../../src/lib/csvMap';
import { daysSpan } from '../../src/lib/costMath';

const sample = parseCsv(readFileSync('public/data/optiagent_sample.csv', 'utf8'));
const known = JSON.parse(readFileSync('public/data/model_info.json', 'utf8')).models.map((m: any) => m.model_id);

describe('parseCsv', () => {
  it('reads the sample: 8 columns, 800 rows (CRLF ok)', () => {
    expect(sample.headers.length).toBe(8); expect(sample.rows.length).toBe(800);
  });
  it('handles quoted commas', () => expect(parseCsv('a,b\n"x,y",2\n').rows).toEqual([{ a: 'x,y', b: '2' }]));
});
describe('mapColumns', () => {
  it('sample headers map to themselves, nothing missing', () => {
    const { mapping, missing } = mapColumns(sample.headers);
    expect(missing).toEqual([]);
    expect(mapping).toMatchObject({ task_type: 'task_type', model_tier: 'model_tier', input_tokens: 'input_tokens', output_tokens: 'output_tokens', cost_usd: 'cost_usd', timestamp: 'timestamp', latency_sec: 'latency_sec', user_team: 'user_team' });
    expect(mapping.model_name).toBeUndefined();
  });
  it('aliases, ignoring case', () => {
    const { mapping, missing } = mapColumns(['Task', 'Model', 'Prompt_Tokens', 'COMPLETION_TOKENS', 'extra']);
    expect(missing).toEqual([]);
    expect(mapping).toMatchObject({ task_type: 'Task', model_name: 'Model', input_tokens: 'Prompt_Tokens', output_tokens: 'COMPLETION_TOKENS' });
  });
  it('lists missing required columns (UI shows a dropdown)', () => {
    expect(mapColumns(['task_type', 'model_tier', 'input_tokens']).missing).toEqual(['output_tokens']);
    expect(mapColumns(['task_type', 'input_tokens', 'output_tokens']).missing).toEqual(['model']);
  });
});
const id = { task_type: 'task_type', model_tier: 'model_tier', input_tokens: 'input_tokens', output_tokens: 'output_tokens' };
const base = { task_type: 'email_classification', model_tier: 'premium', input_tokens: '100', output_tokens: '10' };
const mix = (bad: number) => Array.from({ length: 10 }, (_, i) => (i < bad ? { ...base, model_tier: 'huge' } : { ...base }));
describe('validateRows', () => {
  it('sample: 800 accepted, 0 rejected, 30 days', () => {
    const { mapping } = mapColumns(sample.headers);
    const v = validateRows(sample.rows, mapping, known);
    expect(v.accepted.length).toBe(800); expect(v.rejected.length).toBe(0); expect(v.stop).toBe(false);
    expect(daysSpan(v.accepted.map((r: any) => r.timestamp))).toBe(30);
  });
  it('unknown tier rejected with reason', () => {
    const v = validateRows(mix(1), id, known);
    expect(v.rejected.length).toBe(1); expect(v.rejected[0].reason).toContain('tier');
  });
  it('exactly 50% rejected continues, over 50% stops with a message', () => {
    expect(validateRows(mix(5), id, known).stop).toBe(false);
    const s = validateRows(mix(6), id, known);
    expect(s.stop).toBe(true); expect(s.message.length).toBeGreaterThan(0);
  });
  it('bad token numbers rejected', () => {
    const v = validateRows([{ ...base, input_tokens: '-5' }, { ...base, output_tokens: 'abc' }, { ...base }], id, known);
    expect(v.rejected.length).toBe(2); expect(v.rejected[0].reason).toContain('number');
  });
  it('model_name mode: known model ok (any case), unknown rejected', () => {
    const mp = { task_type: 'task', model_name: 'model', input_tokens: 'in', output_tokens: 'out' };
    const rows = [{ task: 'x', model: 'GPT-6-LUNA', in: '1', out: '2' }, { task: 'x', model: 'mystery', in: '1', out: '2' }];
    const v = validateRows(rows, mp, known);
    expect(v.accepted.length).toBe(1); expect(v.accepted[0].model_id).toBe('gpt-6-luna');
    expect(v.rejected[0].reason).toContain('model');
  });
  it('accepted rows are numbers; missing optional columns give null', () => {
    const r = validateRows([{ ...base }], id, known).accepted[0];
    expect(r.input_tokens).toBe(100); expect(r.cost_usd).toBeNull(); expect(r.timestamp).toBeNull();
  });
});
describe('groupRows', () => {
  const { mapping } = mapColumns(sample.headers);
  const acc = validateRows(sample.rows, mapping, known).accepted;
  const counts = (g: any[]) => Object.fromEntries(g.map(x => [x.group_id, x.n]));
  it('sample groups and sizes', () => {
    expect(counts(groupRows(acc, 10))).toEqual({
      'email_classification__premium': 120, 'invoice_data_extraction__premium': 440, 'customer_support_reply__premium': 60,
      'customer_support_reply__mid': 60, 'code_generation__mid': 60, 'contract_summarization__premium': 60 });
  });
  it('small groups are TOO_SMALL (threshold is a parameter)', () => {
    expect(groupRows(acc, 10).every(g => g.status === 'OK')).toBe(true);
    const g = groupRows(acc, 100);
    expect(g.filter(x => x.status === 'TOO_SMALL').length).toBe(4);
    expect(g.filter(x => x.status === 'OK').map(x => x.group_id).sort()).toEqual(['email_classification__premium', 'invoice_data_extraction__premium']);
  });
});
