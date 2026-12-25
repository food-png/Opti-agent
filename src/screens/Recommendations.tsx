/**
 * Recommendations: candidate cost comparison per group, the Guard decision with
 * its reason, WARN tick boxes, and the final Approve / Reject (HA-1..HA-6).
 *
 * Approval is only a record in this browser. It changes no real system.
 */

import { Link } from 'react-router-dom';
import DecisionBadge from '../components/DecisionBadge';
import NoData from '../components/NoData';
import { checkPlan, groupAction, highRiskTicked, recommendedOf } from '../lib/approval';
import { formatSaving, formatTokens, ruleText, savingPercent, taskLabel } from '../lib/labels';
import { formatMoney, formatRange, type Currency } from '../lib/money';
import { canSelect, groupTier, type BudgetLevel, type Candidate, type Group } from '../lib/plan';
import type { ModelInfoFile } from '../data/results';
import { useAppState } from '../state/appState';
import './screens-o4.css';

const UNKNOWN = 'UNKNOWN';

const LEVEL_CLASS: Record<BudgetLevel, string> = {
  Sufficient: 'badge-level badge-sufficient',
  'Potentially insufficient': 'badge-level badge-potential',
  'High risk': 'badge-level badge-high',
  Insufficient: 'badge-level badge-insufficient',
  'Budget not given': 'badge-level badge-none',
};

function modelTier(modelInfo: ModelInfoFile | null, modelId: string): string {
  return modelInfo?.models?.find((m) => m.model_id === modelId)?.tier ?? UNKNOWN;
}

/** Numbers behind a Guard decision, taken from results.json and model_info.json. */
export function numbersText(candidate: Candidate, group: Group, modelInfo: ModelInfoFile | null): string[] {
  const lines: string[] = [];
  const rules = candidate.rule_ids ?? [];
  if (rules.includes('GR-L1')) {
    const tpm = modelInfo?.models?.find((m) => m.model_id === candidate.model_id)?.provider_limit_tpm?.value;
    lines.push(
      `One request needs about ${formatTokens(candidate.need_tokens)} tokens. Tokens-per-minute limit: ${
        typeof tpm === 'number' ? formatTokens(tpm) : UNKNOWN
      }.`,
    );
  } else if (candidate.decision !== 'OK' && typeof candidate.need_tokens === 'number') {
    lines.push(
      `Needs about ${formatTokens(candidate.need_tokens)} tokens. Context window: ${formatTokens(
        candidate.window_tokens,
      )}.`,
    );
  }
  if (typeof candidate.rows_not_fit === 'number' && candidate.rows_not_fit > 0) {
    lines.push(
      `${candidate.rows_not_fit} of ${typeof group.n === 'number' ? group.n : UNKNOWN} rows do not fit.`,
    );
  }
  return lines;
}

function ActionBox({
  group,
  ticked,
  onToggle,
}: {
  group: Group;
  ticked: boolean;
  onToggle: () => void;
}) {
  const action = groupAction(group);
  const rec = recommendedOf(group);

  if (action === 'auto' && rec) {
    return (
      <div className="action-box">
        <strong>Included in the plan (OK)</strong>
        <p className="action-note">Switch to {rec.model_id}. No tick needed.</p>
      </div>
    );
  }
  if (action === 'tick' && rec) {
    return (
      <div className={ticked ? 'action-box is-ticked' : 'action-box'}>
        <label className="tick">
          <input type="checkbox" checked={ticked} onChange={onToggle} />
          <span>Switch to {rec.model_id} (WARN)</span>
        </label>
        <p className="action-note">
          {ticked ? 'Ticked: this change is in the plan.' : 'Not ticked: keep current.'}
          {group.high_risk === true ? ' High-risk task: a human must check this change.' : ''}
        </p>
      </div>
    );
  }
  return (
    <div className="action-box">
      <strong>Keep current</strong>
      <p className="action-note">
        {rec === null ? 'No candidate passed Guard.' : 'The recommended candidate cannot be selected (VETO).'}
      </p>
    </div>
  );
}

function disabledReason(
  code: 'BUDGET_INSUFFICIENT' | 'GUARD_NOT_RUN' | null,
  gap: number | null,
  currency: Currency,
): string {
  if (code === 'GUARD_NOT_RUN') return 'Approve is disabled: Guard was not run on this file.';
  if (code === 'BUDGET_INSUFFICIENT') {
    return `Approve is disabled: the plan is Insufficient. You need about ${
      gap === null ? UNKNOWN : formatMoney(gap, currency)
    } more per month. Tick more WARN changes or raise the budget on the Dashboard.`;
  }
  return '';
}

export default function Recommendations() {
  const {
    source,
    currency,
    results,
    modelInfo,
    budgetUsd,
    tickedIds,
    toggleTick,
    approvalStatus,
    approvalDecidedAt,
    approve,
    reject,
  } = useAppState();

  if (source !== 'sample') {
    return (
      <div className="screen">
        <h1 className="page-title">Recommendations</h1>
        <NoData />
      </div>
    );
  }

  const groups = results?.groups ?? [];
  if (groups.length === 0) {
    return (
      <div className="screen">
        <h1 className="page-title">Recommendations</h1>
        <section className="card hero-card">
          <h2 className="hero-title">Candidate cost comparison</h2>
          <p className="muted">Groups: {UNKNOWN}</p>
        </section>
      </div>
    );
  }

  // Sample results are precomputed by the Python engine, so Guard has run.
  const check = checkPlan({ groups, ticked: tickedIds, budgetUsd, guardRun: true });
  const { totals, budget, gate } = check;
  const reasonText = disabledReason(gate.reasonCode, gate.gap, currency);
  const riskTicked = highRiskTicked(groups, check.ticked);

  return (
    <div className="screen">
      <h1 className="page-title">Recommendations</h1>

      <section className="card hero-card">
        <h2 className="hero-title">Candidate cost comparison</h2>
        <p className="card-sub">
          Per month. Costs are <span className="tag">ESTIMATED</span>, quality is{' '}
          <span className="tag">NOT TESTED</span>. WARN changes are off until you tick them.
        </p>
      </section>

      {groups.map((group) => {
        const rec = recommendedOf(group);
        const isTicked = check.ticked.includes(group.group_id);
        return (
          <section key={group.group_id} className="card group-card">
            <div className="group-head">
              <div>
                <h2 className="group-title">
                  {taskLabel(group.group_id)}
                  {group.high_risk === true ? <span className="tag-risk">High-risk</span> : null}
                </h2>
                <p className="group-meta">
                  Now on {groupTier(group.group_id) || UNKNOWN} tier. Rows:{' '}
                  {typeof group.n === 'number' ? group.n : UNKNOWN}. Current cost{' '}
                  <span className="tag">ACTUAL</span> {formatMoney(group.current_usd, currency)}
                </p>
              </div>
              <ActionBox
                group={group}
                ticked={isTicked}
                onToggle={() => toggleTick(group.group_id)}
              />
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Estimated cost</th>
                    <th className="num">Saving</th>
                    <th>Guard</th>
                    <th>Why</th>
                  </tr>
                </thead>
                <tbody>
                  {group.candidates.map((candidate) => {
                    const isRec = rec !== null && candidate.model_id === rec.model_id;
                    const saving = savingPercent(group.current_usd, candidate.cost_low, candidate.cost_high);
                    const rules = candidate.rule_ids ?? [];
                    const numbers = numbersText(candidate, group, modelInfo);
                    return (
                      <tr key={candidate.model_id} className={isRec ? 'is-recommended' : undefined}>
                        <td>
                          <div className="cell-main">
                            {candidate.model_id}
                            {isRec ? <span className="tag">Recommended</span> : null}
                          </div>
                          <div className="cell-sub">tier: {modelTier(modelInfo, candidate.model_id)}</div>
                        </td>
                        <td className="num">
                          {formatRange(candidate.cost_low, candidate.cost_high, currency)}
                        </td>
                        <td className="num">{formatSaving(saving)}</td>
                        <td>
                          <DecisionBadge decision={candidate.decision} />
                          {canSelect(candidate) ? null : (
                            <div className="cell-sub">Cannot be selected</div>
                          )}
                        </td>
                        <td>
                          {rules.length === 0 ? (
                            <p className="why-text">No Guard rule fired.</p>
                          ) : (
                            <div className="chips">
                              {rules.map((id) => (
                                <span key={id} className="chip" title={ruleText(id)}>
                                  {id}
                                </span>
                              ))}
                            </div>
                          )}
                          {rules.map((id) => (
                            <p key={id} className="why-text">
                              {ruleText(id)}
                            </p>
                          ))}
                          {numbers.map((line) => (
                            <p key={line} className="cell-sub">
                              {line}
                            </p>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      <section className="card plan-panel">
        <h2 className="card-title">Plan and approval</h2>

        <div className="plan-line">
          <span>
            Current <span className="tag">ACTUAL</span>{' '}
            <span className="plan-figure">{formatMoney(totals.current, currency)}</span>
          </span>
          <span>
            Plan after your ticks <span className="tag">ESTIMATED</span>{' '}
            <span className="plan-figure">{formatRange(totals.low, totals.high, currency)}</span>
          </span>
          <span className="muted">
            Ticked WARN changes: {check.ticked.length}
            {riskTicked.length > 0 ? ` (high-risk: ${riskTicked.length})` : ''}
          </span>
        </div>

        <div className="plan-line">
          <span className={LEVEL_CLASS[budget.level]}>{budget.level}</span>
          {budget.level === 'Budget not given' ? (
            <span className="muted">
              No budget typed. Set it on the <Link to="/dashboard" className="text-link">Dashboard</Link>.
            </span>
          ) : (
            <span className="muted">ESTIMATED, per month, safety buffer 20%</span>
          )}
          <span className="muted">Status:</span>
          <span
            className={`status-pill ${
              approvalStatus === 'APPROVED'
                ? 'status-approved'
                : approvalStatus === 'REJECTED'
                  ? 'status-rejected'
                  : 'status-pending'
            }`}
          >
            {approvalStatus}
          </span>
        </div>

        <div className="plan-actions">
          <button type="button" className="button button-primary" disabled={!gate.approveEnabled} onClick={approve}>
            Approve
          </button>
          <button type="button" className="button button-danger" onClick={reject}>
            Reject
          </button>
          {!gate.approveEnabled && reasonText !== '' ? <span className="why-disabled">{reasonText}</span> : null}
        </div>

        <p className="muted">
          {approvalStatus === 'PENDING'
            ? 'PENDING until you click Approve or Reject. This is only a record in this browser. It changes no real system.'
            : `Recorded ${approvalDecidedAt ?? UNKNOWN} in this browser only. It changes no real system. Change a tick or the budget and the status returns to PENDING.`}
        </p>
      </section>
    </div>
  );
}
