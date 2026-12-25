/**
 * Results for a user's own CSV, computed in the browser (src/lib/ownFile.ts).
 * Guard and Advisor do not run here: costs are ESTIMATED ranges only, no
 * OK / WARN / VETO decision, and the plan can never be approved (HA-4).
 */

import { useEffect, useState } from 'react';
import { formatSaving, savingPercent, taskLabel } from '../lib/labels';
import { formatMoney, formatRange, USD_TO_INR, type Currency } from '../lib/money';
import type { ColumnKey } from '../lib/csvMap';
import { budgetLevel, type BudgetLevel } from '../lib/plan';
import type { OwnAnalysis, OwnGroup } from '../lib/ownFile';
import { useAppState } from '../state/appState';
import '../screens/screens-o4.css';
import '../screens/screens-o6.css';

const UNKNOWN = 'UNKNOWN';
const GUARD_NOT_RUN = 'Guard and Advisor not run on this file';

const LEVEL_CLASS: Record<BudgetLevel, string> = {
  Sufficient: 'badge-level badge-sufficient',
  'Potentially insufficient': 'badge-level badge-potential',
  'High risk': 'badge-level badge-high',
  Insufficient: 'badge-level badge-insufficient',
  'Budget not given': 'badge-level badge-none',
};

const MAP_LABEL: Record<string, string> = {
  task_type: 'Task type column',
  input_tokens: 'Input tokens column',
  output_tokens: 'Output tokens column',
};

interface Props {
  fileName: string;
  /** Set when the file could not be read at all. */
  error: string | null;
  analysis: OwnAnalysis | null;
  modelInfoMissing: boolean;
  onMap: (key: ColumnKey, header: string) => void;
}

type SortKey = 'saving' | 'current' | 'name';

function ColumnSelect({
  label,
  headers,
  value,
  onPick,
}: {
  label: string;
  headers: string[];
  value: string;
  onPick: (header: string) => void;
}) {
  return (
    <label className="map-field">
      <span className="field-label">{label}</span>
      <select className="select" value={value} onChange={(event) => event.target.value !== '' && onPick(event.target.value)}>
        <option value="">-- choose a column --</option>
        {headers.map((header) => (
          <option key={header} value={header}>
            {header}
          </option>
        ))}
      </select>
    </label>
  );
}

function BudgetBox({ currency }: { currency: Currency }) {
  const { budgetUsd, setBudgetUsd } = useAppState();
  const toDisplay = (usd: number) => (currency === 'INR' ? usd * USD_TO_INR : usd);
  const toUsd = (value: number) => (currency === 'INR' ? value / USD_TO_INR : value);
  const parse = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const value = Number(raw.replace(/,/g, ''));
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const show = (usd: number | null) => (usd === null ? '' : String(Math.round(toDisplay(usd) * 100) / 100));
  const [text, setText] = useState(() => show(budgetUsd));

  useEffect(() => {
    const typed = parse(text);
    const target = budgetUsd === null ? null : toDisplay(budgetUsd);
    const same =
      (typed === null && target === null) || (typed !== null && target !== null && Math.abs(typed - target) < 0.01);
    if (!same) setText(show(budgetUsd));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetUsd, currency]);

  return (
    <label className="map-field">
      <span className="field-label">Monthly budget ({currency})</span>
      <input
        className="text-input"
        inputMode="decimal"
        value={text}
        placeholder="not given"
        onChange={(event) => {
          setText(event.target.value);
          const value = parse(event.target.value);
          setBudgetUsd(value === null ? null : toUsd(value));
        }}
      />
    </label>
  );
}

function GroupsTable({ groups, currency }: { groups: OwnGroup[]; currency: Currency }) {
  const [sortKey, setSortKey] = useState<SortKey>('saving');
  const rows = [...groups].sort((a, b) => {
    if (sortKey === 'current') return (b.current ?? -1) - (a.current ?? -1);
    if (sortKey === 'name') return taskLabel(a.group_id).localeCompare(taskLabel(b.group_id));
    return b.possible_saving - a.possible_saving;
  });

  return (
    <>
      <div className="sort-row">
        <label className="field-label" htmlFor="own-sort">
          Sort by
        </label>
        <select id="own-sort" className="select" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
          <option value="saving">Possible saving</option>
          <option value="current">Current cost</option>
          <option value="name">Task name</option>
        </select>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Group</th>
              <th className="num">Rows</th>
              <th className="num">Current cost</th>
              <th>Cheapest option (Guard NOT RUN)</th>
              <th className="num">
                Estimated cost <span className="tag">ESTIMATED</span>
              </th>
              <th className="num">Saving</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.group_id}>
                <td>
                  <div className="cell-main">
                    {taskLabel(g.group_id)}
                    {g.high_risk ? <span className="tag-risk">High-risk</span> : null}
                  </div>
                  <div className="cell-sub">on {g.current_tier} tier</div>
                </td>
                <td className="num">{g.n}</td>
                <td className="num">
                  {formatMoney(g.current, currency)} <span className="tag">{g.current_label}</span>
                </td>
                <td>{g.best ? g.best.model_id : 'Keep current'}</td>
                <td className="num">{g.best ? formatRange(g.best.cost_low, g.best.cost_high, currency) : '-'}</td>
                <td className="num">{g.best ? formatSaving(g.saving) : '-'}</td>
                <td>
                  <p className="why-text">
                    {g.status === 'TOO_SMALL'
                      ? 'TOO_SMALL: not analysed, keep current.'
                      : g.low_confidence
                        ? 'Unknown task type: keep current (LOW_CONFIDENCE).'
                        : g.high_risk
                          ? 'High-risk: needs a human check and the Python Guard. No pick.'
                          : g.best
                            ? 'Estimated cost only. Not a recommendation.'
                            : 'No cheaper option found. Keep current.'}
                  </p>
                  {g.candidates.length > 0 ? (
                    <details>
                      <summary className="cell-sub">All {g.candidates.length} candidates costed</summary>
                      {g.candidates.map((c) => (
                        <p key={c.model_id} className="cell-sub">
                          {c.model_id} ({c.tier}): {formatRange(c.cost_low, c.cost_high, currency)}
                        </p>
                      ))}
                    </details>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function OwnFileSection({ fileName, error, analysis, modelInfoMissing, onMap }: Props) {
  const { currency, budgetUsd } = useAppState();

  if (error !== null) {
    return (
      <section className="card own-card">
        <h2 className="card-title">Your file: {fileName}</h2>
        <p className="why-disabled">{error}</p>
      </section>
    );
  }
  if (analysis === null) return null;

  if (analysis.status === 'needs_mapping') {
    const missing = analysis.missing;
    return (
      <section className="card own-card">
        <h2 className="card-title">Your file: {fileName}</h2>
        <p>Some required columns were not found. Pick them from the lists (no model is used).</p>
        <div className="map-form">
          {missing.map((key) =>
            key === 'model' ? (
              <div key={key} className="map-pair">
                <ColumnSelect
                  label="Model tier column (small, mid, premium)"
                  headers={analysis.headers}
                  value={analysis.mapping.model_tier ?? ''}
                  onPick={(header) => onMap('model_tier', header)}
                />
                <span className="muted">or</span>
                <ColumnSelect
                  label="Model name column"
                  headers={analysis.headers}
                  value={analysis.mapping.model_name ?? ''}
                  onPick={(header) => onMap('model_name', header)}
                />
              </div>
            ) : (
              <ColumnSelect
                key={key}
                label={MAP_LABEL[key] ?? key}
                headers={analysis.headers}
                value={analysis.mapping[key as ColumnKey] ?? ''}
                onPick={(header) => onMap(key as ColumnKey, header)}
              />
            ),
          )}
        </div>
      </section>
    );
  }

  if (analysis.status === 'stopped') {
    return (
      <section className="card own-card">
        <h2 className="card-title">Your file: {fileName}</h2>
        <p className="why-disabled">Stopped. {analysis.message}</p>
        {analysis.reasons.length > 0 ? (
          <ul className="reason-list">
            {analysis.reasons.map((r) => (
              <li key={r.reason}>
                {r.count} x {r.reason}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    );
  }

  const { totals } = analysis;
  const level =
    analysis.monthly && totals.plan_low !== null && totals.plan_high !== null
      ? budgetLevel(budgetUsd, totals.plan_low, totals.plan_high)
      : null;

  return (
    <section className="card own-card">
      <h2 className="card-title">Your file: {fileName}</h2>
      <p className="guard-banner">{GUARD_NOT_RUN}. Every cost below is ESTIMATED and nothing here is a recommendation.</p>
      {modelInfoMissing ? <p className="why-disabled">model_info.json not found: prices are UNKNOWN.</p> : null}

      <p>
        Rows read: {analysis.rows_total}. Used: {analysis.rows_used}. Rejected: {analysis.rows_rejected}.{' '}
        {analysis.days !== null
          ? `Period: ${analysis.days} days. Costs are per month (total x 30 / days).`
          : 'No timestamp: costs are for the whole file.'}
      </p>
      {analysis.reasons.length > 0 ? (
        <ul className="reason-list">
          {analysis.reasons.map((r) => (
            <li key={r.reason}>
              {r.count} x rejected: {r.reason}
            </li>
          ))}
        </ul>
      ) : null}
      {analysis.notes.length > 0 ? (
        <ul className="reason-list">
          {analysis.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      <GroupsTable groups={analysis.groups} currency={currency} />

      <div className="own-totals">
        <span>
          Current <span className="tag">{analysis.groups.every((g) => g.current_label === 'ACTUAL') ? 'ACTUAL' : 'ESTIMATED'}</span>{' '}
          <strong>{formatMoney(totals.current, currency)}</strong>
        </span>
        <span>
          If every group moved to its cheapest option (not checked) <span className="tag">ESTIMATED</span>{' '}
          <strong>
            {totals.plan_low !== null && totals.plan_high !== null
              ? formatRange(totals.plan_low, totals.plan_high, currency)
              : UNKNOWN}
          </strong>{' '}
          (saving about{' '}
          {totals.current !== null && totals.plan_low !== null && totals.plan_high !== null
            ? formatSaving(savingPercent(totals.current, totals.plan_low, totals.plan_high))
            : UNKNOWN}
          )
        </span>
      </div>

      <div className="own-budget">
        <BudgetBox currency={currency} />
        {analysis.monthly ? (
          level === null ? (
            <span className="muted">Budget level: {UNKNOWN}</span>
          ) : (
            <>
              <span className={LEVEL_CLASS[level.level]}>{level.level}</span>
              <span className="muted">ESTIMATED, per month, safety buffer 20%, from the cheapest-option estimate</span>
              {level.level === 'Insufficient' && level.gap !== null ? (
                <span className="why-disabled">You need about {formatMoney(level.gap, currency)} more per month.</span>
              ) : null}
            </>
          )
        ) : (
          <span className="muted">No timestamp: no monthly figure and no budget check.</span>
        )}
      </div>

      <div className="plan-actions">
        <button type="button" className="button button-primary" disabled>
          Approve
        </button>
        <span className="why-disabled">Approve is disabled: {GUARD_NOT_RUN}.</span>
      </div>
      <p className="hero-foot">
        Answer quality is NOT TESTED. For Guard decisions and the final approval, use the sample data (precomputed by the
        Python engine). Your file stays in this browser.
      </p>
    </section>
  );
}
