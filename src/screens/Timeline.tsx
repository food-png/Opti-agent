/**
 * Decision timeline: the six steps the Python engine runs for one group.
 *
 * Nothing on this screen is computed. Rows, confidence, candidates, Guard
 * decisions and rule ids come from results.json; model facts come from
 * model_info.json. A missing field is shown as UNKNOWN.
 */

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import DecisionBadge from '../components/DecisionBadge';
import NoData from '../components/NoData';
import { groupAction, recommendedOf } from '../lib/approval';
import { ruleText, taskLabel } from '../lib/labels';
import { formatMoney, formatRange } from '../lib/money';
import { countDecisions, groupTier, type Candidate, type Group } from '../lib/plan';
import type { ModelInfoFile } from '../data/results';
import { useAppState } from '../state/appState';
import { numbersText } from './Recommendations';
import './screens-o4.css';
import './screens-o5.css';

const UNKNOWN = 'UNKNOWN';

function countText(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : UNKNOWN;
}

/** The candidate with the lowest high estimate: the cheapest estimate for the group. */
function cheapestOf(group: Group): Candidate | null {
  let best: Candidate | null = null;
  for (const candidate of group.candidates) {
    if (typeof candidate.cost_high !== 'number' || !Number.isFinite(candidate.cost_high)) continue;
    if (best === null || candidate.cost_high < best.cost_high) best = candidate;
  }
  return best;
}

/** The line the human approval step shows for this group. */
function approvalLine(group: Group, ticked: boolean): string {
  const action = groupAction(group);
  if (action === 'auto') return 'Included in the plan (OK). No tick needed.';
  if (action === 'tick') {
    return ticked
      ? 'Needs your tick (WARN). Ticked: this change is in the plan.'
      : 'Needs your tick (WARN). Not ticked, keep current.';
  }
  return 'Keep current.';
}

function statusClass(status: string): string {
  if (status === 'APPROVED') return 'status-pill status-approved';
  if (status === 'REJECTED') return 'status-pill status-rejected';
  return 'status-pill status-pending';
}

function Step({
  number,
  title,
  guard = false,
  children,
}: {
  number: number;
  title: string;
  guard?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={guard ? 'tl-step tl-step-guard' : 'tl-step'}>
      <span className="tl-num">{number}</span>
      <div className="tl-body">
        <h3 className="tl-title">
          {title}
          {guard ? <span className="tag tag-guard">Guard</span> : null}
        </h3>
        {children}
      </div>
    </li>
  );
}

export default function Timeline() {
  const { source, currency, results, modelInfo, tickedIds, approvalStatus, approvalDecidedAt } =
    useAppState();
  const [pickedId, setPickedId] = useState<string | null>(null);

  if (source !== 'sample') {
    return (
      <div className="screen">
        <h1 className="page-title">Decision timeline</h1>
        <NoData />
      </div>
    );
  }

  const groups = results?.groups ?? [];
  if (groups.length === 0) {
    return (
      <div className="screen">
        <h1 className="page-title">Decision timeline</h1>
        <section className="card hero-card">
          <h2 className="hero-title">Steps for one group</h2>
          <p className="muted">Groups: {UNKNOWN}</p>
        </section>
      </div>
    );
  }

  const group = groups.find((g) => g.group_id === pickedId) ?? groups[0];
  const modelInfoFile: ModelInfoFile | null = modelInfo;
  const meta = results?.meta;
  const advisor = results?.advisor;

  const counts = countDecisions([group]);
  const rec = recommendedOf(group);
  const recRules = rec?.rule_ids ?? [];
  const recNumbers = rec ? numbersText(rec, group, modelInfoFile) : [];
  const vetoes = group.candidates.filter((c) => c.decision === 'VETO');
  const cheapest = cheapestOf(group);
  const ticked = tickedIds.includes(group.group_id);

  return (
    <div className="screen">
      <h1 className="page-title">Decision timeline</h1>

      <section className="card hero-card">
        <div className="group-head">
          <div>
            <h2 className="hero-title">Steps for one group</h2>
            <p className="card-sub">
              The six steps in order. Every decision comes from results.json, made by the Python
              engine.
            </p>
          </div>
          <div className="sort-row">
            <label className="field-label" htmlFor="timeline-group">
              Group
            </label>
            <select
              id="timeline-group"
              className="select"
              value={group.group_id}
              onChange={(event) => setPickedId(event.target.value)}
            >
              {groups.map((g) => (
                <option key={g.group_id} value={g.group_id}>
                  {taskLabel(g.group_id)} ({groupTier(g.group_id) || UNKNOWN})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <ol className="timeline">
        <Step number={1} title="Preprocessor">
          <p className="tl-line">
            {countText(group.n)} rows in this group. Rows used overall: {countText(meta?.rows_used)}.
            Rejected overall: {countText(meta?.rows_rejected)}.
          </p>
          <p className="tl-line">
            Current cost <span className="tag">ACTUAL</span>{' '}
            {formatMoney(group.current_usd, currency)} per month.
          </p>
        </Step>

        <Step number={2} title="Hybrid Analyzer">
          <p className="tl-line">
            Confidence: {group.confidence ?? UNKNOWN}. High-risk:{' '}
            {group.high_risk === true ? 'yes' : group.high_risk === false ? 'no' : UNKNOWN}.
          </p>
          <p className="tl-line muted">Analyzer source: {meta?.analyzer_source ?? UNKNOWN}.</p>
        </Step>

        <Step number={3} title="Optimizer">
          <p className="tl-line">
            Candidates costed: {group.candidates.length}.
          </p>
          <p className="tl-line">
            Cheapest estimated <span className="tag">ESTIMATED</span>{' '}
            {cheapest ? formatRange(cheapest.cost_low, cheapest.cost_high, currency) : UNKNOWN}
            {cheapest ? ` on ${cheapest.model_id}.` : '.'}
          </p>
        </Step>

        <Step number={4} title="Predictive Guard" guard>
          <p className="tl-line">
            OK {counts.OK} / WARN {counts.WARN} / VETO {counts.VETO}
          </p>
          {rec === null ? (
            <p className="tl-line">No candidate passed Guard. Keep current.</p>
          ) : (
            <>
              <p className="tl-line">
                Recommended: {rec.model_id} <DecisionBadge decision={rec.decision} />
              </p>
              {recRules.length > 0 ? (
                <div className="chips">
                  {recRules.map((id) => (
                    <span key={id} className="chip" title={ruleText(id)}>
                      {id}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="tl-line muted">No Guard rule fired.</p>
              )}
              {recNumbers.map((line) => (
                <p key={line} className="tl-line muted">
                  {line}
                </p>
              ))}
            </>
          )}
          {vetoes.map((candidate) => {
            const rules = candidate.rule_ids ?? [];
            const numbers = numbersText(candidate, group, modelInfoFile);
            return (
              <p key={candidate.model_id} className="tl-veto-line">
                <strong>{candidate.model_id}</strong> {rules.length === 0 ? 'no rule ids' : rules.join(', ')}
                {numbers.length > 0 ? `: ${numbers.join(' ')}` : ''}
              </p>
            );
          })}
        </Step>

        <Step number={5} title="Advisor">
          <p className="tl-line">
            {advisor?.text ?? 'Advisor note: UNKNOWN'}
          </p>
          {advisor?.text ? (
            <p className="tl-line muted">Source: {advisor.source ?? UNKNOWN}.</p>
          ) : null}
        </Step>

        <Step number={6} title="Human approval">
          <p className="tl-line">{approvalLine(group, ticked)}</p>
          <p className="tl-line">
            Plan status: <span className={statusClass(approvalStatus)}>{approvalStatus}</span>
            {approvalDecidedAt ? ` decided ${approvalDecidedAt}` : ''}
          </p>
          <p className="tl-line muted">
            Only a record in this browser.{' '}
            <Link to="/recommendations" className="text-link">
              Open Recommendations
            </Link>
          </p>
        </Step>
      </ol>
    </div>
  );
}
