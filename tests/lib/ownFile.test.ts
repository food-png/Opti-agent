import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import type { ModelInfoFile } from '../../src/data/results';
import { analyzeOwnFile, MIN_ROWS, type OwnAnalysis, type OwnGroup } from '../../src/lib/ownFile';

const sampleText = readFileSync('public/data/optiagent_sample.csv', 'utf8');
const modelInfo: ModelInfoFile = JSON.parse(readFileSync('public/data/model_info.json', 'utf8'));
const engine = JSON.parse(readFileSync('public/data/example_results.json', 'utf8'));

function ok(a: OwnAnalysis) {
  if (a.status !== 'ok') throw new Error(`expected ok, got ${a.status}`);
  return a;
}
const find = (groups: OwnGroup[], id: string) => groups.find((g) => g.group_id === id)!;

/** Build a small CSV text. */
function csv(header: string[], rows: Array<Array<string | number>>): string {
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
const many = (n: number, row: Array<string | number>) => Array.from({ length: n }, () => row);

describe('own file = the sample CSV, checked against the Python engine', () => {
  const a = ok(analyzeOwnFile({ text: sampleText, modelInfo }));

  it('reads 800 rows, 0 rejected, 30 days, monthly figures', () => {
    expect(a.rows_total).toBe(800);
    expect(a.rows_used).toBe(800);
    expect(a.rows_rejected).toBe(0);
    expect(a.days).toBe(30);
    expect(a.monthly).toBe(true);
    expect(a.groups.length).toBe(6);
    expect(MIN_ROWS).toBe(30);
  });
  it('current cost is ACTUAL and equals the engine (22.4211 in total)', () => {
    expect(a.totals.current).toBeCloseTo(22.4211, 3);
    for (const g of a.groups) {
      expect(g.current_label).toBe('ACTUAL');
      expect(g.current).toBeCloseTo(engine.groups.find((e: any) => e.group_id === g.group_id).current_usd, 3);
    }
  });
  it('every candidate cost equals the engine within 0.0002 (26 of 26, none missing or extra)', () => {
    let count = 0;
    for (const e of engine.groups) {
      const g = find(a.groups, e.group_id);
      expect(g.candidates.map((c) => c.model_id).sort()).toEqual(e.candidates.map((c: any) => c.model_id).sort());
      for (const ec of e.candidates) {
        const c = g.candidates.find((x) => x.model_id === ec.model_id)!;
        expect(Math.abs(c.cost_low - ec.cost_low)).toBeLessThan(0.0002);
        expect(Math.abs(c.cost_high - ec.cost_high)).toBeLessThan(0.0002);
        count += 1;
      }
    }
    expect(count).toBe(26);
  });
  it('task output stats (nearest rank) equal the engine task_stats', () => {
    for (const [task, stat] of Object.entries(engine.task_stats.tasks as Record<string, any>)) {
      expect(a.taskStats[task]).toEqual({ n: stat.n, output_p50: stat.output_p50, output_p95: stat.output_p95 });
    }
  });
  it('Guard was not run: no decisions, high-risk groups never get a pick', () => {
    expect(find(a.groups, 'invoice_data_extraction__premium').best).toBeNull();
    expect(find(a.groups, 'contract_summarization__premium').best).toBeNull();
    expect(find(a.groups, 'invoice_data_extraction__premium').high_risk).toBe(true);
    expect(find(a.groups, 'email_classification__premium').best?.model_id).toBe('gpt-6-luna');
    expect(a.groups.every((g) => !('decision' in g))).toBe(true);
  });
  it('cheapest-option total: high-risk groups keep current', () => {
    expect(a.totals.plan_low).toBeCloseTo(13.989, 2);
    expect(a.totals.plan_high).toBeCloseTo(14.004, 2);
  });
});

describe('column matching and stopping rules (file 06)', () => {
  const H = ['task_type', 'model_tier', 'input_tokens', 'output_tokens'];
  it('missing required column = needs_mapping; a dropdown choice fixes it', () => {
    const text = csv(['use_case', 'tier', 'prompt_tokens', 'answer_len'], many(40, ['code_generation', 'mid', 100, 50]));
    const a = analyzeOwnFile({ text, modelInfo });
    expect(a.status).toBe('needs_mapping');
    if (a.status === 'needs_mapping') expect(a.missing).toEqual(['output_tokens']);
    const b = ok(analyzeOwnFile({ text, modelInfo, mappingOverride: { output_tokens: 'answer_len' } }));
    expect(b.rows_used).toBe(40);
  });
  it('aliases work: task, model name, tokens_in, tokens_out', () => {
    const text = csv(['task', 'model', 'tokens_in', 'tokens_out'], many(30, ['code_generation', 'GPT-6.2-SOL', 1000, 400]));
    const a = ok(analyzeOwnFile({ text, modelInfo }));
    expect(a.groups[0].group_id).toBe('code_generation__gpt-6.2-sol');
    expect(a.groups[0].current_tier).toBe('mid');
    expect(a.groups[0].current_label).toBe('ESTIMATED');
  });
  it('over 50% rows rejected = stopped with a message; exactly 50% continues', () => {
    const good = ['email_classification', 'premium', 100, 10];
    const bad = ['email_classification', 'giant', 100, 10];
    const six = analyzeOwnFile({ text: csv(H, [...many(4, good), ...many(6, bad)]), modelInfo });
    expect(six.status).toBe('stopped');
    if (six.status === 'stopped') {
      expect(six.message).toContain('more than half');
      expect(six.rows_rejected).toBe(6);
    }
    const half = analyzeOwnFile({ text: csv(H, [...many(5, good), ...many(5, bad)]), modelInfo });
    expect(half.status).toBe('ok');
    if (half.status === 'ok') expect(half.rows_rejected).toBe(5);
  });
  it('rejected reasons are counted', () => {
    const rows = [...many(40, ['email_classification', 'premium', 100, 10]), ['email_classification', 'giant', 1, 1], ['email_classification', 'giant', 1, 1]];
    const a = ok(analyzeOwnFile({ text: csv(H, rows), modelInfo }));
    expect(a.rows_rejected).toBe(2);
    expect(a.reasons[0].count).toBe(2);
    expect(a.reasons[0].reason).toContain('tier');
  });
  it('an empty file or a header without rows is stopped, never a crash', () => {
    expect(analyzeOwnFile({ text: '', modelInfo }).status).toBe('stopped');
    expect(analyzeOwnFile({ text: H.join(','), modelInfo }).status).toBe('stopped');
  });
});

describe('groups, costs and budget inputs', () => {
  const H = ['task_type', 'model_tier', 'input_tokens', 'output_tokens'];
  it('small group = TOO_SMALL: no candidates, keeps current', () => {
    const text = csv(H, [...many(29, ['email_classification', 'premium', 1000, 100]), ...many(30, ['code_generation', 'mid', 1000, 100])]);
    const a = ok(analyzeOwnFile({ text, modelInfo }));
    const small = find(a.groups, 'email_classification__premium');
    expect(small.status).toBe('TOO_SMALL');
    expect(small.candidates).toEqual([]);
    expect(small.best).toBeNull();
    expect(find(a.groups, 'code_generation__mid').status).toBe('OK');
  });
  it('unknown task type = keep current, LOW_CONFIDENCE', () => {
    const a = ok(analyzeOwnFile({ text: csv(H, many(30, ['poetry', 'premium', 1000, 100])), modelInfo }));
    expect(a.groups[0].low_confidence).toBe(true);
    expect(a.groups[0].candidates).toEqual([]);
    expect(a.groups[0].best).toBeNull();
  });
  it('no cost_usd: current is ESTIMATED from the reference model; no timestamp: no monthly figure', () => {
    // 30 rows x (1000 in, 100 out) on the premium reference gpt-6.3-astra (8 / 40 per 1M) = 30 x 0.012
    const a = ok(analyzeOwnFile({ text: csv(H, many(30, ['code_generation', 'premium', 1000, 100])), modelInfo }));
    expect(a.monthly).toBe(false);
    expect(a.days).toBeNull();
    expect(a.groups[0].current_label).toBe('ESTIMATED');
    expect(a.groups[0].current).toBeCloseTo(0.36, 6);
    expect(a.notes.join(' ')).toContain('No timestamp');
  });
  it('cost_usd present: ACTUAL, scaled to a month (15 days x 2)', () => {
    const rows = [...many(15, ['code_generation', 'mid', 1000, 100, 0.01, '2026-11-01']), ...many(15, ['code_generation', 'mid', 1000, 100, 0.01, '2026-11-15'])];
    const a = ok(analyzeOwnFile({ text: csv([...H, 'cost_usd', 'timestamp'], rows), modelInfo }));
    expect(a.days).toBe(15);
    expect(a.groups[0].current_label).toBe('ACTUAL');
    expect(a.groups[0].current).toBeCloseTo(0.3 * 30 / 15, 6);
  });
  it('team filter keeps only that team (needs a user_team column)', () => {
    const rows = [...many(30, ['code_generation', 'mid', 1000, 100, 'support']), ...many(30, ['code_generation', 'mid', 5000, 100, 'sales'])];
    const text = csv([...H, 'user_team'], rows);
    expect(ok(analyzeOwnFile({ text, modelInfo })).rows_analysed).toBe(60);
    expect(ok(analyzeOwnFile({ text, modelInfo, team: 'Support' })).rows_analysed).toBe(30);
    const noTeam = ok(analyzeOwnFile({ text: csv(H, many(30, ['code_generation', 'mid', 1, 1])), modelInfo, team: 'support' }));
    expect(noTeam.rows_analysed).toBe(30);
    expect(noTeam.notes.join(' ')).toContain('no user_team column');
  });
  it('model_info missing: candidates cannot be costed (UNKNOWN), never a crash', () => {
    const a = ok(analyzeOwnFile({ text: csv(H, many(30, ['code_generation', 'mid', 1000, 100])), modelInfo: null }));
    expect(a.groups[0].candidates).toEqual([]);
    expect(a.groups[0].current).toBeNull();
    expect(a.groups[0].current_label).toBe('UNKNOWN');
    expect(a.totals.current).toBeNull();
  });
});
