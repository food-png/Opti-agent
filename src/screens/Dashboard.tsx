/**
 * Dashboard: spend vs possible saving, decision counts, the advisor note and
 * the monthly budget box.
 *
 * All money comes from results.json in USD and is displayed through the
 * currency toggle (INR is ESTIMATED). Plan and budget rules live in
 * src/lib/plan.ts; nothing here invents a number.
 */

import { useEffect, useState } from 'react';
import { formatMoney, formatRange, USD_TO_INR, type Currency } from '../lib/money';
import {
  budgetLevel,
  countDecisions,
  planTotals,
  type BudgetLevel,
  type PlanTotals,
} from '../lib/plan';
import { useAppState } from '../state/appState';
import NoData from '../components/NoData';

const UNKNOWN = 'UNKNOWN';

const LEVEL_CLASS: Record<BudgetLevel, string> = {
  Sufficient: 'badge-level badge-sufficient',
  'Potentially insufficient': 'badge-level badge-potential',
  'High risk': 'badge-level badge-high',
  Insufficient: 'badge-level badge-insufficient',
  'Budget not given': 'badge-level badge-none',
};

/** The budget field shows the typed currency, two decimals. */
function displayBudget(usd: number | null, currency: Currency): string {
  if (usd === null || !Number.isFinite(usd)) return '';
  const value = currency === 'INR' ? usd * USD_TO_INR : usd;
  return value.toFixed(2);
}

/** Whole percent, or null when it cannot be computed. */
function percent(part: number, whole: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return null;
  return Math.round((part / whole) * 100);
}

function widthPct(value: number, max: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return '0%';
  return `${Math.min(100, Math.max(0, (value / max) * 100))}%`;
}

function savingText(totals: PlanTotals, known: boolean): string {
  if (!known) return 'saving about UNKNOWN';
  const from = percent(totals.current - totals.high, totals.current);
  const to = percent(totals.current - totals.low, totals.current);
  if (from === null || to === null) return 'saving about UNKNOWN';
  return `saving about ${from}% to ${to}%`;
}

interface RangeBarProps {
  label: string;
  tag: 'ACTUAL' | 'ESTIMATED';
  low: number | null;
  high: number | null;
  scaleMax: number;
  valueText: string;
  noteText: string;
}

function RangeBar({ label, tag, low, high, scaleMax, valueText, noteText }: RangeBarProps) {
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span className="bar-label">
          {label} <span className="tag">{tag}</span>
        </span>
        <span className="bar-value">{valueText}</span>
      </div>
      <div className="bar-track">
        <div
          className="bar-fill"
          style={{ width: low === null || high === null ? '0%' : widthPct(high, scaleMax) }}
        />
        <div
          className="bar-solid"
          style={{ width: low === null ? '0%' : widthPct(low, scaleMax) }}
        />
      </div>
      <p className="bar-note">{noteText}</p>
    </div>
  );
}

export default function Dashboard() {
  const { source, currency, results, budgetUsd, setBudgetUsd, planChoice, setPlanChoice } =
    useAppState();
  const [budgetText, setBudgetText] = useState(() => displayBudget(budgetUsd, currency));

  // Reformat the field when the currency changes. Typing is never reformatted.
  useEffect(() => {
    setBudgetText(displayBudget(budgetUsd, currency));
  }, [currency]);

  if (source !== 'sample') return <NoData />;

  const groups = results?.groups ?? [];
  const known = results !== null && groups.length > 0;

  const okTotals = planTotals(groups, []);
  const warnTicked = groups
    .filter((group) =>
      group.candidates.some(
        (candidate) =>
          candidate.model_id === group.recommended_model_id && candidate.decision === 'WARN',
      ),
    )
    .map((group) => group.group_id);
  const allTotals = planTotals(groups, warnTicked);

  const checkedTotals = planChoice === 'warn' ? allTotals : okTotals;
  const budget = budgetLevel(budgetUsd, checkedTotals.low, checkedTotals.high);
  const counts = countDecisions(groups);

  const scaleMax = known ? okTotals.current : 0;
  const advisorText = results?.advisor?.text;
  const advisorSource = results?.advisor?.source ?? UNKNOWN;

  const changeBudget = (text: string) => {
    setBudgetText(text);
    const trimmed = text.trim();
    if (trimmed === '') {
      setBudgetUsd(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setBudgetUsd(null);
      return;
    }
    // The stored budget is always USD; an INR entry is converted with the
    // single rate in money.ts.
    setBudgetUsd(currency === 'INR' ? parsed / USD_TO_INR : parsed);
  };

  return (
    <div className="screen">
      <h1 className="page-title">Dashboard</h1>

      <section className="card hero-card">
        <h2 className="card-title">Spend vs possible saving</h2>
        <p className="card-sub">Per month, from results.json.</p>

        <RangeBar
          label="Current spend"
          tag="ACTUAL"
          low={known ? okTotals.current : null}
          high={known ? okTotals.current : null}
          scaleMax={scaleMax}
          valueText={known ? formatMoney(okTotals.current, currency) : UNKNOWN}
          noteText="Today's spend on the logs."
        />
        <RangeBar
          label="Only OK changes"
          tag="ESTIMATED"
          low={known ? okTotals.low : null}
          high={known ? okTotals.high : null}
          scaleMax={scaleMax}
          valueText={known ? formatRange(okTotals.low, okTotals.high, currency) : UNKNOWN}
          noteText={savingText(okTotals, known)}
        />
        <RangeBar
          label="All WARN changes ticked"
          tag="ESTIMATED"
          low={known ? allTotals.low : null}
          high={known ? allTotals.high : null}
          scaleMax={scaleMax}
          valueText={known ? formatRange(allTotals.low, allTotals.high, currency) : UNKNOWN}
          noteText={savingText(allTotals, known)}
        />

        <p className="hero-foot">Estimated. Answer quality is NOT TESTED.</p>
      </section>

      <div className="card-grid three">
        <div className="card stat-card">
          <span className="stat-label">OK</span>
          <span className="stat-value stat-ok">{known ? counts.OK : UNKNOWN}</span>
        </div>
        <div className="card stat-card">
          <span className="stat-label">WARN</span>
          <span className="stat-value stat-warn">{known ? counts.WARN : UNKNOWN}</span>
        </div>
        <div className="card stat-card">
          <span className="stat-label">VETO</span>
          <span className="stat-value stat-veto">{known ? counts.VETO : UNKNOWN}</span>
        </div>
      </div>

      <div className="notes-row">
        <p className="muted">Counted over all candidate models of all groups.</p>
        {known && counts.VETO > 0 ? (
          <p className="veto-note">Real VETO found: see Agent activity</p>
        ) : null}
      </div>

      <section className="card">
        <h2 className="card-title">Advisor note</h2>
        {advisorText ? (
          <>
            <p className="advisor-text">{advisorText}</p>
            <p className="muted">Source: {advisorSource}</p>
          </>
        ) : (
          <p className="advisor-text">Advisor note: UNKNOWN</p>
        )}
      </section>

      <section className="card budget-card">
        <h2 className="card-title">Monthly budget</h2>

        <div className="budget-row">
          <label className="field-label" htmlFor="budget-input">
            Budget in {currency}
          </label>
          <input
            id="budget-input"
            type="number"
            className="budget-input"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={budgetText}
            onChange={(event) => changeBudget(event.target.value)}
          />
        </div>

        <div className="plan-choice">
          <span className="field-label">Plan to check</span>
          <label className="radio">
            <input
              type="radio"
              name="plan-choice"
              checked={planChoice === 'ok'}
              onChange={() => setPlanChoice('ok')}
            />
            Only OK changes
          </label>
          <label className="radio">
            <input
              type="radio"
              name="plan-choice"
              checked={planChoice === 'warn'}
              onChange={() => setPlanChoice('warn')}
            />
            All WARN ticked
          </label>
        </div>

        <div className="budget-result">
          <span className={LEVEL_CLASS[budget.level]}>{budget.level}</span>
          <span className="muted">
            Plan: {known ? formatRange(checkedTotals.low, checkedTotals.high, currency) : UNKNOWN}{' '}
            per month
          </span>
        </div>

        <p className="muted">ESTIMATED, per month, safety buffer 20%</p>

        {budget.level === 'Insufficient' && budget.gap !== null ? (
          <p className="budget-gap">
            You need about {formatMoney(budget.gap, currency)} more per month
          </p>
        ) : null}

        <p className="muted">Insufficient means the whole plan is vetoed, not each model.</p>

        {/* TODO: changing the budget will reset approval to PENDING (built in a later task). */}
      </section>
    </div>
  );
}
