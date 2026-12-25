/**
 * Plain-words helpers for the Analysis and Recommendations screens.
 * No decision is made here: Guard decisions and rule ids come from results.json
 * (made by the Python engine). This file only explains rule ids in simple words.
 */

/** "email_classification__premium" -> "Email classification". */
export function taskLabel(groupId: string): string {
  const task = (groupId.split('__')[0] ?? '').replace(/_/g, ' ').trim();
  if (task === '') return 'UNKNOWN';
  return task.charAt(0).toUpperCase() + task.slice(1);
}

/** Plain words for the Guard rule ids in docs (locked Guard rules). */
const RULE_TEXT: Record<string, string> = {
  'GR-P1': 'Token ranges were predicted before any switch',
  'GR-P2': 'Token ranges were predicted before any switch',
  'GR-P3': 'Token ranges were predicted before any switch',
  'GR-P4': 'Token ranges were predicted before any switch',
  'GR-C1': 'The request may not fit the model context window',
  'GR-C2': 'The request goes past the 90% context margin',
  'GR-O1': 'The needed output may be bigger than the model maximum output',
  'GR-O2': 'The needed output may be bigger than the model maximum output',
  'GR-U1': 'A limit needed for this check is UNKNOWN',
  'GR-U2': 'Reasoning support of this model is UNKNOWN',
  'GR-F1': 'A needed feature is missing or UNKNOWN',
  'GR-L1': 'One request is bigger than the tokens-per-minute limit',
  'GR-B1': 'Batch model: not real-time',
  'GR-R1': 'High-risk task: a human must check this change',
  'GR-R2': 'High-risk task with weak evidence',
  'GR-T1': 'Below the recommended tier for this task',
  'GR-E0': 'Low prediction confidence: keep current',
  'GR-E1': 'Low prediction confidence: keep current',
  'GR-Q1': 'Budget check on the whole plan',
  'GR-Q2': 'Budget or quota check',
  'GR-Q3': 'Budget or quota check',
  'GR-D1': 'Final decision rule: any VETO wins, then any WARN',
};

/** Plain words for a rule id. An id we do not know is shown as it is. */
export function ruleText(ruleId: string): string {
  return RULE_TEXT[ruleId] ?? ruleId;
}

/** 11220 -> "11,220". Missing or invalid values give "UNKNOWN". */
export function formatTokens(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'UNKNOWN';
  return Math.round(value).toLocaleString('en-US');
}

export interface SavingRange {
  /** Whole percent, lowest estimate. */
  min: number;
  /** Whole percent, highest estimate. */
  max: number;
}

/**
 * CF-4: a saving counts only if the candidate's HIGH cost is below current.
 * min = (current - high) / current, max = (current - low) / current.
 * Returns null when there is no saving or a value is missing.
 */
export function savingPercent(
  current: number | null | undefined,
  costLow: number | null | undefined,
  costHigh: number | null | undefined,
): SavingRange | null {
  if (
    typeof current !== 'number' ||
    typeof costLow !== 'number' ||
    typeof costHigh !== 'number' ||
    !Number.isFinite(current) ||
    !Number.isFinite(costLow) ||
    !Number.isFinite(costHigh) ||
    current <= 0 ||
    costHigh >= current
  ) {
    return null;
  }
  return {
    min: Math.round(((current - costHigh) / current) * 100),
    max: Math.round(((current - costLow) / current) * 100),
  };
}

/** "99%" when both ends match, otherwise "98% to 99%". */
export function formatSaving(range: SavingRange | null): string {
  if (range === null) return 'no saving';
  return range.min === range.max ? `${range.min}%` : `${range.min}% to ${range.max}%`;
}
