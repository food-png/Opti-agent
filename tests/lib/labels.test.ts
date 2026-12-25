import { describe, it, expect } from 'vitest';
import { taskLabel, ruleText, formatTokens, savingPercent, formatSaving } from '../../src/lib/labels';

describe('labels', () => {
  it('taskLabel makes plain words from a group id', () => {
    expect(taskLabel('email_classification__premium')).toBe('Email classification');
    expect(taskLabel('code_generation__mid')).toBe('Code generation');
    expect(taskLabel('')).toBe('UNKNOWN');
  });
  it('ruleText explains known rule ids and keeps unknown ids as they are', () => {
    expect(ruleText('GR-L1')).toContain('tokens-per-minute');
    expect(ruleText('GR-B1')).toContain('not real-time');
    expect(ruleText('GR-ZZ')).toBe('GR-ZZ');
  });
  it('formatTokens', () => {
    expect(formatTokens(11220)).toBe('11,220');
    expect(formatTokens(undefined)).toBe('UNKNOWN');
  });
  it('savingPercent follows CF-4: counts only if high < current', () => {
    expect(savingPercent(6.9091, 0.0864, 0.0963)).toEqual({ min: 99, max: 99 });
    expect(savingPercent(1, 0.5, 1.2)).toBeNull();
    expect(savingPercent(1, 0.5, 1)).toBeNull();
    expect(savingPercent(undefined, 0.5, 0.6)).toBeNull();
    expect(savingPercent(22.4211, 14.4322, 14.4913)).toEqual({ min: 35, max: 36 });
  });
  it('formatSaving', () => {
    expect(formatSaving({ min: 99, max: 99 })).toBe('99%');
    expect(formatSaving({ min: 35, max: 36 })).toBe('35% to 36%');
    expect(formatSaving(null)).toBe('no saving');
  });
});
