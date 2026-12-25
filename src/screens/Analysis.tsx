/**
 * Analysis: the waste table by group.
 *
 * Every number comes from results.json (made by the Python engine). The Guard
 * badge is the decision of the recommended candidate; a group with no usable
 * candidate shows KEEP (keep current). Savings follow CF-4: they count only
 * when the candidate's HIGH cost is below the current cost.
 */

import { useState } from 'react';
import DecisionBadge from '../components/DecisionBadge';
import NoData from '../components/NoData';
import { recommendedOf } from '../lib/approval';
import { formatSaving, ruleText, savingPercent, taskLabel } from '../lib/labels';
import { formatMoney, formatRange } from '../lib/money';
import { canSelect, countDecisions, groupTier, planTotals, type Group } from '../lib/plan';
import { useAppState } from '../state/appState';
import './screens-o4.css';

const UNKNOWN = 'UNKNOWN';

type SortKey = 'saving' | 'current' | 'name';

interface Row {
  group: Group;
  tier: string;
  rec: ReturnType<typeof recommendedOf>;
  usable: boolean;
  potential: number;
}

function buildRow(group: Group): Row {
  const rec = recommendedOf(group);
  const usable = rec !== null && canSelect(rec);
  const potential =
    rec !== null && usable && rec.cost_high < group.current_usd ? group.current_usd - rec.cost_high : 0;
  return { group, tier: groupTier(group.group_id) || UNKNOWN, rec, usable, potential };
}

export default function Analysis() {
  const { source, currency, results } = useAppState();
  const [sortKey, setSortKey] = useState<SortKey>('saving');

  if (source !== 'sample') {
    return (
      <div className="screen">
        <h1 className="page-title">Analysis</h1>
        <NoData />
      </div>
    );
  }

  const groups = results?.groups ?? [];
  if (groups.length === 0) {
    return (
      <div className="screen">
        <h1 className="page-title">Analysis</h1>
        <section className="card hero-card">
          <h2 className="hero-title">Waste table by group</h2>
          <p className="muted">Groups: {UNKNOWN}</p>
        </section>
      </div>
    );
  }

  const rows = groups.map(buildRow).sort((a, b) => {
    if (sortKey === 'current') return b.group.current_usd - a.group.current_usd;
    if (sortKey === 'name') return taskLabel(a.group.group_id).localeCompare(taskLabel(b.group.group_id));
    return b.potential - a.potential;
  });

  const onlyOk = planTotals(groups, []);
  const rowsTotal = groups.reduce((sum, g) => sum + (typeof g.n === 'number' ? g.n : 0), 0);

  return (
    <div className="screen">
      <h1 className="page-title">Analysis</h1>

      <section className="card hero-card">
        <div className="group-head">
          <div>
            <h2 className="hero-title">Waste table by group</h2>
            <p className="card-sub">
              Per month, from results.json. A group is one task on one tier.
            </p>
          </div>
          <div className="sort-row">
            <label className="field-label" htmlFor="sort-by">
              Sort by
            </label>
            <select
              id="sort-by"
              className="select"
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as SortKey)}
            >
              <option value="saving">Possible saving</option>
              <option value="current">Current cost</option>
              <option value="name">Task name</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Group</th>
                <th className="num">Rows</th>
                <th className="num">
                  Current cost <span className="tag">ACTUAL</span>
                </th>
                <th>Best candidate</th>
                <th className="num">
                  Estimated cost <span className="tag">ESTIMATED</span>
                </th>
                <th className="num">
                  Saving <span className="tag">ESTIMATED</span>
                </th>
                <th>Guard</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ group, tier, rec, usable }) => {
                const counts = countDecisions([group]);
                const saving = usable && rec ? savingPercent(group.current_usd, rec.cost_low, rec.cost_high) : null;
                const rules = rec?.rule_ids ?? [];
                return (
                  <tr key={group.group_id}>
                    <td>
                      <div className="cell-main">
                        {taskLabel(group.group_id)}
                        {group.high_risk === true ? <span className="tag-risk">High-risk</span> : null}
                      </div>
                      <div className="cell-sub">
                        on {tier} tier. Confidence: {group.confidence ?? UNKNOWN}
                      </div>
                    </td>
                    <td className="num">{typeof group.n === 'number' ? group.n : UNKNOWN}</td>
                    <td className="num">{formatMoney(group.current_usd, currency)}</td>
                    <td>{usable && rec ? rec.model_id : 'Keep current'}</td>
                    <td className="num">
                      {usable && rec ? formatRange(rec.cost_low, rec.cost_high, currency) : '-'}
                    </td>
                    <td className="num">{usable ? formatSaving(saving) : '-'}</td>
                    <td>
                      <DecisionBadge decision={usable && rec ? rec.decision : null} />
                      <div className="cell-sub">
                        OK {counts.OK} / WARN {counts.WARN} / VETO {counts.VETO}
                      </div>
                    </td>
                    <td>
                      {rec === null ? (
                        <p className="why-text">No candidate passed Guard. Keep current.</p>
                      ) : rules.length === 0 ? (
                        <p className="why-text">No Guard rule fired.</p>
                      ) : (
                        <>
                          <div className="chips">
                            {rules.map((id) => (
                              <span key={id} className="chip" title={ruleText(id)}>
                                {id}
                              </span>
                            ))}
                          </div>
                          <p className="why-text">{ruleText(rules[0])}</p>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              <tr className="total-row">
                <td>All groups</td>
                <td className="num">{rowsTotal > 0 ? rowsTotal : UNKNOWN}</td>
                <td className="num">{formatMoney(onlyOk.current, currency)}</td>
                <td>Only OK changes</td>
                <td className="num">{formatRange(onlyOk.low, onlyOk.high, currency)}</td>
                <td className="num">
                  {formatSaving(savingPercent(onlyOk.current, onlyOk.low, onlyOk.high))}
                </td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>

        <p className="hero-foot">
          Estimated. A saving counts only when the high estimate is below the current cost. Answer
          quality is NOT TESTED. The Guard decision comes from results.json (Python rules).
        </p>
      </section>
    </div>
  );
}
