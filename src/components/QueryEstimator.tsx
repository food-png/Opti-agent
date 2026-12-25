/**
 * "Cost a query" (docs/UI_SPEC.md, file 07). No model is called and the typed
 * text is not sent or stored: it only lives in this component's state.
 */

import { useState } from 'react';
import DecisionBadge from './DecisionBadge';
import { formatTokens, taskLabel } from '../lib/labels';
import { formatRange } from '../lib/money';
import { KNOWN_TASKS, estimateForAllModels, guessTask, pickStats, type PickedStats } from '../lib/queryUi';
import type { TaskStat } from '../data/results';
import { useAppState } from '../state/appState';
import '../screens/screens-o4.css';
import '../screens/screens-o6.css';

const UNKNOWN = 'UNKNOWN';

const humanTask = (task: string) => taskLabel(`${task}__`);

function wholeNumber(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

export default function QueryEstimator({ ownStats }: { ownStats: Record<string, TaskStat> | null }) {
  const { currency, results, modelInfo } = useAppState();
  const [query, setQuery] = useState('');
  const [taskChoice, setTaskChoice] = useState('');
  const [extra, setExtra] = useState('0');
  const [typedOutput, setTypedOutput] = useState('');

  const guess = guessTask(query);
  const task = taskChoice !== '' ? taskChoice : (guess ?? '');
  const picked = task !== '' ? pickStats(task, ownStats, results?.task_stats) : null;
  const typed = wholeNumber(typedOutput);
  const stats: PickedStats | null =
    picked ?? (typed !== null && typed > 0 ? { stats: { p50: typed, p95: typed }, source: 'typed by you' } : null);
  const extraTokens = wholeNumber(extra) ?? 0;

  const rows =
    query.trim() !== '' && task !== '' && stats !== null
      ? estimateForAllModels({ chars: query.length, extraTokens, task, stats: stats.stats }, modelInfo)
      : [];
  const needsHuman = rows.some((r) => r.estimate?.needsHumanCheck === true);

  return (
    <div className="query-box">
      <label className="field-label" htmlFor="query-text">
        Your prompt (it stays in this browser: not sent, not stored)
      </label>
      <textarea
        id="query-text"
        className="prompt-input"
        rows={4}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Type the prompt you plan to send, for example: Reply to a customer who says their order is late and asks for a refund."
      />

      <div className="query-fields">
        <label className="map-field">
          <span className="field-label">Task type</span>
          <select className="select" value={taskChoice} onChange={(event) => setTaskChoice(event.target.value)}>
            <option value="">{guess ? `Auto guess: ${humanTask(guess)}` : 'Auto guess: none, pick one'}</option>
            {KNOWN_TASKS.map((t) => (
              <option key={t} value={t}>
                {humanTask(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="map-field">
          <span className="field-label">Extra context tokens (system prompt, documents)</span>
          <input
            className="text-input"
            inputMode="numeric"
            value={extra}
            onChange={(event) => setExtra(event.target.value)}
          />
        </label>
      </div>

      {task !== '' && picked === null ? (
        <div className="confirm-box">
          <p>
            No past rows for {humanTask(task)} in {ownStats !== null ? 'your file' : 'the sample'}. Type an expected output
            length. Nothing is guessed silently.
          </p>
          <label className="map-field">
            <span className="field-label">Expected output tokens</span>
            <input
              className="text-input"
              inputMode="numeric"
              value={typedOutput}
              onChange={(event) => setTypedOutput(event.target.value)}
            />
          </label>
        </div>
      ) : null}

      {query.trim() !== '' && task === '' ? <p className="muted">Pick a task type to see the estimate.</p> : null}

      {rows.length > 0 && stats !== null ? (
        <>
          <p className="muted">
            Output length for {humanTask(task)}: {formatTokens(stats.stats.p50)} to {formatTokens(stats.stats.p95)} tokens
            (from {stats.source}
            {stats.source === 'SYNTHETIC sample' ? '' : ''}). Prices from model_info.json.
          </p>
          {needsHuman ? <p className="guard-banner">High-risk task: needs human check.</p> : null}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Tokens per query</th>
                  <th className="num">
                    Cost per 1,000 queries <span className="tag">ESTIMATED</span>
                  </th>
                  <th>Fit</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const e = row.estimate;
                  return (
                    <tr key={row.model_id}>
                      <td>
                        <div className="cell-main">{row.model_id}</div>
                        <div className="cell-sub">tier: {row.tier}</div>
                      </td>
                      <td>
                        {e
                          ? `in ${formatTokens(e.inputLow)} to ${formatTokens(e.inputHigh)}, out ${formatTokens(e.outputLow)} to ${formatTokens(e.outputHigh)}`
                          : UNKNOWN}
                      </td>
                      <td className="num">{e ? formatRange(e.per1000Low, e.per1000High, currency) : `cost ${UNKNOWN}`}</td>
                      <td>
                        {e === null ? (
                          <span className="dec dec-keep">{UNKNOWN}</span>
                        ) : e.fit === 'UNKNOWN' ? (
                          <span className="dec dec-keep">{UNKNOWN}</span>
                        ) : (
                          <DecisionBadge decision={e.fit === 'VETO' ? 'VETO' : 'OK'} />
                        )}
                      </td>
                      <td>
                        {e?.fit === 'VETO' && e.fitRule === 'PROVIDER_LIMIT_TPM' ? (
                          <p className="why-text">
                            One query needs about {formatTokens(e.needTokens)} tokens. Tokens-per-minute limit:{' '}
                            {formatTokens(e.providerLimitTpm)}.
                          </p>
                        ) : null}
                        {e?.fit === 'VETO' && e.fitRule === 'CONTEXT_WINDOW' ? (
                          <p className="why-text">
                            Needs about {formatTokens(e.needTokens)} tokens. Context window: {formatTokens(e.contextWindow)}.
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="hero-foot">
            Answer quality NOT TESTED. Estimated, not a bill. Input tokens use a rough range of 1 token per 5 to 3 characters
            (our own guess; Hindi, code and other text can differ).
          </p>
        </>
      ) : null}
    </div>
  );
}
