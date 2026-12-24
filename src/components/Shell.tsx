/**
 * The frame every screen sits in: header (name, SYNTHETIC badge, USD | INR
 * toggle), the data line, the results.json banner and the left nav.
 */

import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { USD_TO_INR, type Currency } from '../lib/money';
import { useAppState } from '../state/appState';

const NAV_ITEMS = [
  { to: '/', label: 'Homepage', end: true },
  { to: '/dashboard', label: 'Dashboard', end: false },
  { to: '/analysis', label: 'Analysis', end: false },
  { to: '/recommendations', label: 'Recommendations', end: false },
  { to: '/timeline', label: 'Decision timeline', end: false },
  { to: '/activity', label: 'Agent activity', end: false },
];

const CURRENCIES: Currency[] = ['USD', 'INR'];

export default function Shell({ children }: { children: ReactNode }) {
  const { currency, setCurrency, results, resultsMissing } = useAppState();
  const dataLabel = results?.meta?.data_label ?? 'UNKNOWN';
  const rowsUsed = results?.meta?.rows_used;
  const rowsText = typeof rowsUsed === 'number' ? String(rowsUsed) : 'UNKNOWN';

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-name">OptiAgent</span>
          <span className="badge badge-synthetic">SYNTHETIC</span>
        </div>

        <div className="header-right">
          <div className="currency-toggle" role="group" aria-label="Currency">
            {CURRENCIES.map((option) => (
              <button
                key={option}
                type="button"
                className={option === currency ? 'is-active' : ''}
                aria-pressed={option === currency}
                onClick={() => setCurrency(option)}
              >
                {option}
              </button>
            ))}
          </div>
          <p className="rate-note">INR is ESTIMATED. Rate {USD_TO_INR} (FBIL, 21 Dec 2026)</p>
        </div>
      </header>

      <div className="app-body">
        <nav className="side-nav" aria-label="Screens">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <main className="main">
          <p className="data-line">
            Data: {dataLabel}. Rows used: {rowsText}
          </p>
          {resultsMissing ? (
            <div className="banner banner-warning">results.json not found. Showing UNKNOWN.</div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
