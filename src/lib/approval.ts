/**
 * Recommendations logic on top of src/lib/plan.ts (docs/PROJECT_BRIEF.md, HA-1..HA-6).
 *
 * - A group whose recommended candidate is OK is included automatically.
 * - A group whose recommended candidate is WARN has a tick box (off by default).
 * - Anything else keeps the current model (HA-5: a VETO can never be selected).
 * After every tick the plan is recalculated and the budget level is checked
 * again (HA-3). Approve is allowed or blocked by approvalState (HA-4).
 */

import {
  approvalState,
  budgetLevel,
  canSelect,
  planTotals,
  type ApprovalState,
  type BudgetState,
  type Candidate,
  type Group,
  type PlanTotals,
} from './plan';

export type GroupAction = 'auto' | 'tick' | 'keep';

/** The candidate the engine recommended for this group, or null (keep current). */
export function recommendedOf(group: Group): Candidate | null {
  if (!group.recommended_model_id) return null;
  return group.candidates.find((c) => c.model_id === group.recommended_model_id) ?? null;
}

/** auto = OK change, tick = WARN change that needs a tick, keep = keep current. */
export function groupAction(group: Group): GroupAction {
  const candidate = recommendedOf(group);
  if (candidate === null || !canSelect(candidate)) return 'keep';
  return candidate.decision === 'OK' ? 'auto' : 'tick';
}

/** Group ids that have a tick box (HA-2). */
export function tickableIds(groups: Group[]): string[] {
  return groups.filter((g) => groupAction(g) === 'tick').map((g) => g.group_id);
}

/** Keep only ticks that belong to a tickable group. */
export function validTicks(groups: Group[], ticked: string[]): string[] {
  const allowed = new Set(tickableIds(groups));
  return ticked.filter((id, index) => allowed.has(id) && ticked.indexOf(id) === index);
}

/** High-risk groups that are ticked (the approval record lists them). */
export function highRiskTicked(groups: Group[], ticked: string[]): string[] {
  const set = new Set(validTicks(groups, ticked));
  return groups.filter((g) => g.high_risk === true && set.has(g.group_id)).map((g) => g.group_id);
}

export interface PlanCheck {
  ticked: string[];
  totals: PlanTotals;
  budget: BudgetState;
  gate: ApprovalState;
}

/** HA-3 + HA-4: plan after the ticks, budget level, and whether Approve is allowed. */
export function checkPlan(input: {
  groups: Group[];
  ticked: string[];
  budgetUsd: number | null;
  guardRun: boolean;
}): PlanCheck {
  const ticked = validTicks(input.groups, input.ticked);
  const totals = planTotals(input.groups, ticked);
  const budget = budgetLevel(input.budgetUsd, totals.low, totals.high);
  const gate = approvalState({ planLevel: budget.level, guardRun: input.guardRun, gap: budget.gap });
  return { ticked, totals, budget, gate };
}
