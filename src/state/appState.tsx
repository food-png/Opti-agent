/**
 * Browser-session state shared by every screen: the currency choice, the data
 * source, the monthly budget, the plan to check and the loaded data files.
 *
 * The currency and the source live in sessionStorage so a change survives
 * moving between screens. Storage is wrapped in try/catch: a browser that
 * blocks it falls back to an in-memory copy, so the toggle still works.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Currency } from '../lib/money';
import { loadData, type LoadedData, type ModelInfoFile, type Results } from '../data/results';

export type DataSource = 'none' | 'sample';
export type PlanChoice = 'ok' | 'warn';

const CURRENCY_KEY = 'optiagent.currency';
const SOURCE_KEY = 'optiagent.source';
const BUDGET_KEY = 'optiagent.budget_usd';
const PLAN_KEY = 'optiagent.plan_choice';

const memory = new Map<string, string>();

function readSession(key: string): string | null {
  try {
    const value = window.sessionStorage.getItem(key);
    if (value !== null) return value;
  } catch {
    // sessionStorage unavailable: fall back to memory.
  }
  return memory.get(key) ?? null;
}

function writeSession(key: string, value: string | null): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Memory already holds the value.
  }
}

function storedNumber(key: string): number | null {
  const raw = readSession(key);
  if (raw === null || raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export interface AppStateValue {
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  source: DataSource;
  setSource: (source: DataSource) => void;
  budgetUsd: number | null;
  setBudgetUsd: (usd: number | null) => void;
  planChoice: PlanChoice;
  setPlanChoice: (choice: PlanChoice) => void;
  results: Results | null;
  modelInfo: ModelInfoFile | null;
  resultsMissing: boolean;
  modelInfoMissing: boolean;
  loading: boolean;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<Currency>(() =>
    readSession(CURRENCY_KEY) === 'INR' ? 'INR' : 'USD',
  );
  const [source, setSourceState] = useState<DataSource>(() =>
    readSession(SOURCE_KEY) === 'sample' ? 'sample' : 'none',
  );
  const [budgetUsd, setBudgetState] = useState<number | null>(() => storedNumber(BUDGET_KEY));
  const [planChoice, setPlanChoiceState] = useState<PlanChoice>(() =>
    readSession(PLAN_KEY) === 'warn' ? 'warn' : 'ok',
  );
  const [data, setData] = useState<LoadedData | null>(null);

  useEffect(() => {
    let active = true;
    loadData().then((loaded) => {
      if (active) setData(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<AppStateValue>(() => {
    const setCurrency = (next: Currency) => {
      writeSession(CURRENCY_KEY, next);
      setCurrencyState(next);
    };
    const setSource = (next: DataSource) => {
      writeSession(SOURCE_KEY, next);
      setSourceState(next);
    };
    const setBudgetUsd = (next: number | null) => {
      const usable = next !== null && Number.isFinite(next) ? next : null;
      writeSession(BUDGET_KEY, usable === null ? null : String(usable));
      setBudgetState(usable);
    };
    const setPlanChoice = (next: PlanChoice) => {
      writeSession(PLAN_KEY, next);
      setPlanChoiceState(next);
    };
    return {
      currency,
      setCurrency,
      source,
      setSource,
      budgetUsd,
      setBudgetUsd,
      planChoice,
      setPlanChoice,
      results: data?.results ?? null,
      modelInfo: data?.modelInfo ?? null,
      resultsMissing: data?.resultsMissing ?? false,
      modelInfoMissing: data?.modelInfoMissing ?? false,
      loading: data === null,
    };
  }, [currency, source, budgetUsd, planChoice, data]);

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext);
  if (value === null) throw new Error('useAppState must be used inside AppStateProvider');
  return value;
}
