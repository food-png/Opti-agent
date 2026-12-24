/**
 * Plan, budget and approval rules (GR-Q1 buffer 20%, HA-1..HA-6).
 *
 * Plan rule (docs/CONTRACT.md): a group whose recommended candidate is OK uses
 * that candidate's cost; a WARN group uses it ONLY when ticked; otherwise the
 * group keeps current_usd. A VETO candidate is never selectable (HA-5).
 * No numbers here are produced by the UI: groups and candidates come from
 * results.json, made by the Python engine.
 */

export type Decision = 'OK' | 'WARN' | 'VETO';

export interface Candidate {
  model_id: string;
  cost_low: number;
  cost_high: number;
  decision: Decision;
  rule_ids?: string[];
  need_tokens?: number;
  window_tokens?: number;
  rows_not_fit?: number;
}

export interface Group {
  group_id: string;
  current_usd: number;
  recommended_model_id: string | null;
  candidates: Candidate[];
  n?: number;
  high_risk?: boolean;
  confidence?: string;
}

export interface PlanTotals {
  current: number;
  low: number;
  high: number;
}

export type BudgetLevel =
  | 'Sufficient'
  | 'Potentially insufficient'
  | 'High risk'
  | 'Insufficient'
  | 'Budget not given';

export interface BudgetState {
  level: BudgetLevel;
  gap: number | null;
}

export type ApprovalReasonCode = 'BUDGET_INSUFFICIENT' | 'GUARD_NOT_RUN';

export interface ApprovalState {
  approveEnabled: boolean;
  reasonCode: ApprovalReasonCode | null;
  gap: number | null;
}

export interface Approval {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  ticked_high_risk: string[];
}

/** GR-Q1: the plan must fit inside 80% of the typed budget (20% buffer). */
export const BUDGET_BUFFER = 0.2;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function amount(value: unknown): number {
  return isNumber(value) ? value : 0;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** "email_classification__premium" -> "email_classification". */
export function groupTask(groupId: string): string {
  return groupId.split('__')[0];
}

/** "customer_support_reply__mid" -> "mid". */
export function groupTier(groupId: string): string {
  return groupId.split('__')[1] ?? '';
}

/** HA-5: a VETO candidate can never be selected. */
export function canSelect(candidate: { decision?: Decision } | null | undefined): boolean {
  return candidate?.decision === 'OK' || candidate?.decision === 'WARN';
}

function recommendedCandidate(group: Group): Candidate | null {
  if (!group.recommended_model_id) return null;
  return group.candidates.find((c) => c.model_id === group.recommended_model_id) ?? null;
}

/**
 * Plan totals in USD for the given ticked group ids.
 * current = today's spend; low/high = the plan after the OK changes and the
 * ticked WARN changes. Rounded to 4 decimals (the precision of results.json).
 */
export function planTotals(groups: Group[], tickedIds: string[]): PlanTotals {
  const ticked = new Set(tickedIds);
  let current = 0;
  let low = 0;
  let high = 0;

  for (const group of groups) {
    const keep = amount(group.current_usd);
    current += keep;

    const candidate = recommendedCandidate(group);
    const takesChange =
      candidate !== null &&
      canSelect(candidate) &&
      (candidate.decision === 'OK' || ticked.has(group.group_id));

    if (takesChange && candidate) {
      low += amount(candidate.cost_low);
      high += amount(candidate.cost_high);
    } else {
      low += keep;
      high += keep;
    }
  }

  return { current: round4(current), low: round4(low), high: round4(high) };
}

/**
 * GR-Q1 budget levels for a typed monthly budget B (USD).
 * Sufficient: HIGH <= 0.8B. Potentially insufficient: HIGH <= B.
 * High risk: LOW <= B < HIGH. Insufficient: LOW > B (gap = LOW - B).
 * No budget typed: "Budget not given".
 */
export function budgetLevel(
  budgetUsd: number | null | undefined,
  low: number | null | undefined,
  high: number | null | undefined,
): BudgetState {
  if (!isNumber(budgetUsd) || !isNumber(low) || !isNumber(high)) {
    return { level: 'Budget not given', gap: null };
  }
  if (high <= budgetUsd * (1 - BUDGET_BUFFER)) return { level: 'Sufficient', gap: null };
  if (high <= budgetUsd) return { level: 'Potentially insufficient', gap: null };
  if (low <= budgetUsd) return { level: 'High risk', gap: null };
  return { level: 'Insufficient', gap: round4(low - budgetUsd) };
}

/** Decision counts over every candidate in every group. */
export function countDecisions(groups: Group[]): Record<Decision, number> {
  const counts: Record<Decision, number> = { OK: 0, WARN: 0, VETO: 0 };
  for (const group of groups) {
    for (const candidate of group.candidates) {
      if (candidate.decision === 'OK' || candidate.decision === 'WARN' || candidate.decision === 'VETO') {
        counts[candidate.decision] += 1;
      }
    }
  }
  return counts;
}

/**
 * HA-4: Approve stays disabled when the plan is Insufficient (show the budget
 * gap) or when Guard was not run. A missing budget ("Budget not given") does
 * not block approval on its own.
 */
export function approvalState(input: {
  planLevel: BudgetLevel;
  guardRun: boolean;
  gap?: number | null;
}): ApprovalState {
  const gap = isNumber(input.gap) ? input.gap : null;
  if (input.planLevel === 'Insufficient') {
    return { approveEnabled: false, reasonCode: 'BUDGET_INSUFFICIENT', gap };
  }
  if (!input.guardRun) {
    return { approveEnabled: false, reasonCode: 'GUARD_NOT_RUN', gap: null };
  }
  return { approveEnabled: true, reasonCode: null, gap: null };
}

/** HA-6: a new file or a new budget resets the approval to PENDING, no ticks. */
export function resetApproval(): Approval {
  return { status: 'PENDING', ticked_high_risk: [] };
}
