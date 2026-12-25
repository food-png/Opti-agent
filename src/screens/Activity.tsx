/**
 * Agent activity: the log of what the Python agents did, including the real
 * VETO, plus the approval record kept in this browser.
 *
 * If results.json carries events[], those are the log. Otherwise the log is
 * built from the groups: every VETO and WARN candidate is one Guard entry.
 * A VETO always comes from results.json, never from this screen.
 */

import { useState } from 'react';
import DecisionBadge from '../components/DecisionBadge';
import NoData from '../components/NoData';
import { highRiskTicked } from '../lib/approval';
import { formatTokens, ruleText, taskLabel } from '../lib/labels';
import { formatRange } from '../lib/money';
import { groupTier, type Candidate, type Decision, type Group } from '../lib/plan';
import type { AgentEvent, ModelInfoFile } from '../data/results';
import { useAppState } from '../state/appState';
import { numbersText } from './Recommendations';
import './screens-o4.css';
import './screens-o5.css';

const UNKNOWN = 'UNKNOWN';
const GUARD_AGENT = 'Predictive Guard';

type Filter = 'ALL' | 'VETO' | 'WARN';

interface LogEntry {
  key: string;
  agent: string;
  groupId: string;
  modelId: string;
  decision: Decision | null;
  ruleIds: string[];
  numbers: string[];
}

function asDecision(value: string | undefined): Decision | null {
  return value === 'OK' || value === 'WARN' || value === 'VETO' ? value : null;
}

function entriesFromEvents(events: AgentEvent[]): LogEntry[] {
  return events.map((event, index) => ({
    key: `event-${index}`,
    agent: event.agent ?? UNKNOWN,
    groupId: event.group_id ?? UNKNOWN,
    modelId: UNKNOWN,
    decision: asDecision(event.decision),
    ruleIds: event.rule_ids ?? [],
    numbers: typeof event.text === 'string' && event.text !== '' ? [event.text] : [UNKNOWN],
  }));
}

function entriesFromGroups(groups: Group[], modelInfo: ModelInfoFile | null): LogEntry[] {
  const entries: LogEntry[] = [];
  for (const group of groups) {
    for (const candidate of group.candidates) {
      if (candidate.decision !== 'VETO' && candidate.decision !== 'WARN') continue;
      entries.push({
        key: `${group.group_id}|${candidate.model_id}`,
        agent: GUARD_AGENT,
        groupId: group.group_id,
        modelId: candidate.model_id,
        decision: candidate.decision,
        ruleIds: candidate.rule_ids ?? [],
        numbers: numbersText(candidate, group, modelInfo),
      });
    }
  }
  return entries;
}

/** VETO entries first, everything else keeps its order. */
function sortEntries(entries: LogEntry[]): LogEntry[] {
  const rank = (entry: LogEntry) => (entry.decision === 'VETO' ? 0 : 1);
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => rank(a.entry) - rank(b.entry) || a.index - b.index)
    .map((item) => item.entry);
}

/** The VETO with the highest rows_not_fit, otherwise the first VETO. */
function realVeto(groups: Group[]): { group: Group; candidate: Candidate } | null {
  let best: { group: Group; candidate: Candidate } | null = null;
  let bestRows = 0;
  for (const group of groups) {
    for (const candidate of group.candidates) {
      if (candidate.decision !== 'VETO') continue;
      const rows = typeof candidate.rows_not_fit === 'number' ? candidate.rows_not_fit : 0;
      if (best === null || rows > bestRows) {
        best = { group, candidate };
        bestRows = rows;
      }
    }
  }
  return best;
}

function statusClass(status: string): string {
  if (status === 'APPROVED') return 'status-pill status-approved';
  if (status === 'REJECTED') return 'status-pill status-rejected';
  return 'status-pill status-pending';
}

export default function Activity() {
  const {
    source,
    currency,
    results,
    modelInfo,
    tickedIds,
    approvalStatus,
    approvalDecidedAt,
  } = useAppState();
  const [filter, setFilter] = useState<Filter>('ALL');

  if (source !== 'sample') {
    return (
      <div className="screen">
        <h1 className="page-title">Agent activity</h1>
        <NoData />
      </div>
    );
  }

  const groups = results?.groups ?? [];
  if (groups.length === 0) {
    return (
      <div className="screen">
        <h1 className="page-title">Agent activity</h1>
        <section className="card hero-card">
          <h2 className="hero-title">Agent action log with the real VETO</h2>
          <p className="muted">Groups: {UNKNOWN}</p>
        </section>
      </div>
    );
  }

  const events = results?.events ?? [];
  const entries = sortEntries(
    events.length > 0 ? entriesFromEvents(events) : entriesFromGroups(groups, modelInfo),
  );
  const shown = entries.filter((entry) => filter === 'ALL' || entry.decision === filter);

  const veto = realVeto(groups);
  const vetoRules = veto?.candidate.rule_ids ?? [];
  const vetoNumbers = veto ? numbersText(veto.candidate, veto.group, modelInfo) : [];

  const tickedGroups = groups.filter((g) => tickedIds.includes(g.group_id));
  const riskTicked = highRiskTicked(groups, tickedIds);
  const advisor = results?.advisor;

  return (
    <div className="screen">
      <h1 className="page-title">Agent activity</h1>

      <section className="card hero-card">
        <h2 className="hero-title">Agent action log with the real VETO</h2>
        <p className="card-sub">
          Log entries built from results.json, made by the Python engine. A VETO comes from a Python
          rule, never typed by hand.
        </p>
      </section>

      {veto === null ? (
        <section className="card">
          <h2 className="card-title">Real VETO</h2>
          <p className="tl-line">No VETO in this run.</p>
        </section>
      ) : (
        <section className="card veto-card">
          <div className="group-head">
            <div>
              <h2 className="card-title">Real VETO</h2>
              <p className="tl-line">
                <strong>{taskLabel(veto.group.group_id)}</strong> on{' '}
                {groupTier(veto.group.group_id) || UNKNOWN} tier. Model:{' '}
                <strong>{veto.candidate.model_id}</strong> <DecisionBadge decision="VETO" />
              </p>
            </div>
            <span className="muted">
              Estimated cost <span className="tag">ESTIMATED</span>{' '}
              {formatRange(veto.candidate.cost_low, veto.candidate.cost_high, currency)}
            </span>
          </div>
          {vetoRules.length > 0 ? (
            <div className="chips">
              {vetoRules.map((id) => (
                <span key={id} className="chip" title={ruleText(id)}>
                  {id}
                </span>
              ))}
            </div>
          ) : null}
          {vetoRules.map((id) => (
            <p key={id} className="why-text">
              {ruleText(id)}
            </p>
          ))}
          {vetoNumbers.map((line) => (
            <p key={line} className="tl-line muted">
              {line}
            </p>
          ))}
        </section>
      )}

      <section className="card">
        <div className="group-head">
          <h2 className="card-title">Action log</h2>
          <div className="switch" role="group" aria-label="Filter the log">
            {(['ALL', 'VETO', 'WARN'] as Filter[]).map((option) => (
              <button
                key={option}
                type="button"
                className={option === filter ? 'switch-item is-active' : 'switch-item'}
                aria-pressed={option === filter}
                onClick={() => setFilter(option)}
              >
                {option === 'ALL' ? 'All' : option}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Agent</th>
                <th>Group</th>
                <th>Model</th>
                <th>Decision</th>
                <th>Rule</th>
                <th>Numbers</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No entry for this filter.
                  </td>
                </tr>
              ) : (
                shown.map((entry) => (
                  <tr key={entry.key}>
                    <td>{entry.agent}</td>
                    <td>
                      {entry.groupId === UNKNOWN ? UNKNOWN : taskLabel(entry.groupId)}
                      <div className="cell-sub">{entry.groupId}</div>
                    </td>
                    <td>{entry.modelId}</td>
                    <td>
                      <DecisionBadge decision={entry.decision} />
                    </td>
                    <td>
                      {entry.ruleIds.length === 0 ? (
                        <span className="muted">No rule id</span>
                      ) : (
                        <div className="chips">
                          {entry.ruleIds.map((id) => (
                            <span key={id} className="chip" title={ruleText(id)}>
                              {id}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      {entry.numbers.length === 0 ? (
                        <span className="muted">{UNKNOWN}</span>
                      ) : (
                        entry.numbers.map((line) => (
                          <p key={line} className="cell-sub">
                            {line}
                          </p>
                        ))
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="hero-foot">
          {entries.length} log {entries.length === 1 ? 'entry' : 'entries'} from results.json.
          Estimated. Answer quality is NOT TESTED.
        </p>
      </section>

      <div className="card-grid two">
        <section className="card">
          <h2 className="card-title">Approval record</h2>
          <p className="tl-line">
            Status: <span className={statusClass(approvalStatus)}>{approvalStatus}</span>
          </p>
          <p className="tl-line muted">
            Decided: {approvalStatus === 'PENDING' ? 'not decided yet' : approvalDecidedAt ?? UNKNOWN}
          </p>
          <p className="tl-line">
            Ticked groups:{' '}
            {tickedGroups.length === 0
              ? 'none'
              : tickedGroups.map((g) => taskLabel(g.group_id)).join(', ')}
          </p>
          <p className="tl-line">
            High-risk among them: {riskTicked.length}
            {riskTicked.length > 0
              ? ` (${riskTicked.map((id) => taskLabel(id)).join(', ')})`
              : ''}
          </p>
          <p className="tl-line muted">Only a record in this browser. It changes no real system.</p>
        </section>

        <section className="card">
          <h2 className="card-title">Model calls</h2>
          <p className="tl-line">
            Calls: {formatTokens(results?.call_summary?.calls)}. Cache hits:{' '}
            {formatTokens(results?.call_summary?.cache_hits)}.
          </p>
          <p className="tl-line muted">
            From results.json. No model call is made by this dashboard.
          </p>

          <h2 className="card-title sub-block">Advisor note</h2>
          <p className="tl-line">{advisor?.text ?? 'Advisor note: UNKNOWN'}</p>
          {advisor?.text ? (
            <p className="tl-line muted">Source: {advisor.source ?? UNKNOWN}.</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
