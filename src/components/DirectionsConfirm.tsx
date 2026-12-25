/**
 * Confirm step for the typed directions (UI test U8).
 * The text is read with plain rules (src/lib/directions.ts): no model is called.
 * The user sees what was found and clicks to use it. Requests to change Guard,
 * rules, labels or prices are listed as ignored.
 */

import { parseDirections } from '../lib/directions';
import { formatMoney, USD_TO_INR, type Currency } from '../lib/money';

export interface DirectionSettings {
  team: string | null;
  budgetUsd: number | null;
}

interface Props {
  directions: string;
  currency: Currency;
  applied: boolean;
  onApply: (settings: DirectionSettings) => void;
}

export default function DirectionsConfirm({ directions, currency, applied, onApply }: Props) {
  if (directions.trim() === '') return null;

  const parsed = parseDirections(directions);
  const budgetCurrency = parsed.budget?.currency ?? currency;
  const budgetUsd = parsed.budget
    ? budgetCurrency === 'INR'
      ? parsed.budget.amount / USD_TO_INR
      : parsed.budget.amount
    : null;
  const found = parsed.team !== null || parsed.budget !== null;

  return (
    <div className="confirm-box" aria-label="Settings read from your text">
      <strong>Settings read from your text</strong>
      <span className="muted"> (plain rules, no model is called)</span>
      {found ? (
        <ul className="confirm-list">
          {parsed.team !== null ? <li>Team: {parsed.team}</li> : null}
          {parsed.budget !== null && budgetUsd !== null ? (
            <li>
              Budget:{' '}
              {budgetCurrency === 'INR'
                ? `₹${parsed.budget.amount.toLocaleString('en-US')} per month = about ${formatMoney(budgetUsd, 'USD')} (ESTIMATED, rate ${USD_TO_INR})`
                : `${formatMoney(parsed.budget.amount, 'USD')} per month`}
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="muted">Nothing to use found. This box reads a team ("focus on support team") and a budget ("budget 20,000 rupees a month").</p>
      )}
      {parsed.ignored.length > 0 ? (
        <p className="ignored-note">
          Ignored: {parsed.ignored.map((clause) => `"${clause}"`).join(', ')}. Guard rules, labels and prices cannot be changed
          from this box.
        </p>
      ) : null}
      {found ? (
        <div className="confirm-actions">
          <button
            type="button"
            className="button button-quiet"
            onClick={() => onApply({ team: parsed.team, budgetUsd })}
            disabled={applied}
          >
            {applied ? 'Settings applied' : 'Use these settings'}
          </button>
          <span className="muted">The team filter needs a user_team column in your CSV.</span>
        </div>
      ) : null}
    </div>
  );
}
