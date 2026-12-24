/**
 * Homepage: the prompt box is the hero. Nothing here reads a CSV or calls a
 * model yet; "Try sample data" only switches the data source to the SYNTHETIC
 * sample and opens the Dashboard.
 */

import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../state/appState';

type Mode = 'analyze' | 'query';

export default function Homepage() {
  const { setSource, results } = useAppState();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('analyze');
  const [directions, setDirections] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const modelInfoLabel = results?.meta?.model_info_label ?? 'UNKNOWN';

  const startSample = () => {
    setSource('sample');
    navigate('/dashboard');
  };

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setFileName(file ? file.name : null);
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
              {fileName ? (
                <span className="file-note">
                  <span className="file-name">{fileName}</span>
                  <span className="muted">CSV reading comes in a later task.</span>
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="grey-box">Query cost estimator comes in a later task.</div>
        )}

        <div className="hero-actions">
          <button type="button" className="button button-primary" onClick={startSample}>
            Try sample data
          </button>
          <a className="text-link" href="/data/optiagent_sample.csv" download>
            Download sample CSV
          </a>
        </div>
      </section>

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
