/**
 * Homepage: the prompt box is the hero.
 *
 * - "Analyze my logs": typed directions (read with plain rules, user confirms)
 *   plus an own CSV that is read in this browser only (cost math, sorting,
 *   budget, USD/INR). Guard and Advisor do not run on an own file.
 * - "Cost a query": the query cost estimator (no model call).
 * - "Try sample data" switches to the SYNTHETIC sample and opens the Dashboard.
 */

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import DirectionsConfirm, { type DirectionSettings } from '../components/DirectionsConfirm';
import OwnFileSection from '../components/OwnFileSection';
import QueryEstimator from '../components/QueryEstimator';
import type { ColumnKey, ColumnMapping } from '../lib/csvMap';
import { analyzeOwnFile, MIN_ROWS } from '../lib/ownFile';
import { useAppState } from '../state/appState';
import './screens-o6.css';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

interface OwnFile {
  name: string;
  text: string;
  error: string | null;
}

type Mode = 'analyze' | 'query';

export default function Homepage() {
  const { setSource, results, modelInfo, modelInfoMissing, currency, setBudgetUsd, clearDecision } = useAppState();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('analyze');
  const [directions, setDirections] = useState('');
  const [file, setFile] = useState<OwnFile | null>(null);
  const [override, setOverride] = useState<ColumnMapping>({});
  const [team, setTeam] = useState<string | null>(null);
  const [appliedText, setAppliedText] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const analysis = useMemo(
    () =>
      file !== null && file.error === null
        ? analyzeOwnFile({ text: file.text, mappingOverride: override, modelInfo, minRows: MIN_ROWS, team })
        : null,
    [file, override, modelInfo, team],
  );
  const ownStats = analysis?.status === 'ok' ? analysis.taskStats : null;

  const modelInfoLabel = results?.meta?.model_info_label ?? 'UNKNOWN';

  const startSample = () => {
    setSource('sample');
    navigate('/dashboard');
  };

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (picked === null) return;
    setOverride({});
    clearDecision(); // HA-6: a new file starts again from PENDING with no ticks.
    if (picked.size > MAX_FILE_BYTES) {
      setFile({ name: picked.name, text: '', error: 'This file is larger than 5 MB, so it was not read.' });
      return;
    }
    try {
      setFile({ name: picked.name, text: await readFileText(picked), error: null });
    } catch {
      setFile({ name: picked.name, text: '', error: 'The file could not be read.' });
    }
  };

  const mapColumn = (key: ColumnKey, header: string) => {
    setOverride((previous) => {
      const next: ColumnMapping = { ...previous, [key]: header };
      // A file has either a tier column or a model name column; the last pick wins.
      if (key === 'model_tier') delete next.model_name;
      if (key === 'model_name') delete next.model_tier;
      return next;
    });
  };

  const applyDirections = (settings: DirectionSettings) => {
    setTeam(settings.team);
    if (settings.budgetUsd !== null) setBudgetUsd(settings.budgetUsd);
    setAppliedText(directions);
  };

  return (
    <div className="screen">
      <h1 className="page-title">Find where your team overpays for AI</h1>

      <section className="card hero-card">
        <div className="switch" role="group" aria-label="Mode">
          <button
            type="button"
            className={mode === 'analyze' ? 'switch-item is-active' : 'switch-item'}
            aria-pressed={mode === 'analyze'}
            onClick={() => setMode('analyze')}
          >
            Analyze my logs
          </button>
          <button
            type="button"
            className={mode === 'query' ? 'switch-item is-active' : 'switch-item'}
            aria-pressed={mode === 'query'}
            onClick={() => setMode('query')}
          >
            Cost a query
          </button>
        </div>

        {mode === 'analyze' ? (
          <div className="hero-analyze">
            <textarea
              className="prompt-input"
              rows={6}
              value={directions}
              onChange={(event) => setDirections(event.target.value)}
              placeholder="Type directions, for example: focus on support team, budget 20,000 rupees a month"
            />
            <DirectionsConfirm
              directions={directions}
              currency={currency}
              applied={appliedText === directions}
              onApply={applyDirections}
            />

            <div className="hero-row">
              <input
                ref={fileInput}
                type="file"
                accept=".csv"
                className="visually-hidden"
                onChange={pickFile}
              />
              <button
                type="button"
                className="button button-quiet"
                onClick={() => fileInput.current?.click()}
              >
                Attach CSV
              </button>
              {file ? (
                <span className="file-note">
                  <span className="file-name">{file.name}</span>
                  <span className="muted">Read in this browser only. Not uploaded anywhere.</span>
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Kept mounted (hidden) so a typed query is not lost when you switch modes. */}
        <div hidden={mode !== 'query'}>
          <QueryEstimator ownStats={ownStats} />
        </div>

        <div className="hero-actions">
          <button type="button" className="button button-primary" onClick={startSample}>
            Try sample data
          </button>
          <a className="text-link" href={`${import.meta.env.BASE_URL}data/optiagent_sample.csv`} download>
            Download sample CSV
          </a>
        </div>
      </section>

      {mode === 'analyze' && file !== null ? (
        <OwnFileSection
          fileName={file.name}
          error={file.error}
          analysis={analysis}
          modelInfoMissing={modelInfoMissing}
          onMap={mapColumn}
        />
      ) : null}

      <div className="hero-notes">
        <p>SYNTHETIC sample. Results precomputed by the Python engine.</p>
        <p>
          Guard: a rule-based check that can veto or warn before any switch. It runs only in the
          Python engine.
        </p>
        <p>Model facts: {modelInfoLabel}</p>
      </div>
    </div>
  );
}
