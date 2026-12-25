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
import { resetApproval } from '../lib/plan';
import { loadData, type LoadedData, type ModelInfoFile, type Results } from '../data/results';

export type DataSource = 'none' | 'sample';
export type PlanChoice = 'ok' | 'warn';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

const CURRENCY_KEY = 'optiagent.currency';
const SOURCE_KEY = 'optiagent.source';
const BUDGET_KEY = 'optiagent.budget_usd';
const PLAN_KEY = 'optiagent.plan_choice';
const TICKED_KEY = 'optiagent.ticked';
const APPROVAL_KEY = 'optiagent.approval';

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

interface ApprovalRecord {
  status: ApprovalStatus;
  decidedAt: string | null;
}

const PENDING_RECORD: ApprovalRecord = { status: 'PENDING', decidedAt: null };

function storedTicks(): string[] {
  const raw = readSession(TICKED_KEY);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function storedApproval(): ApprovalRecord {
  const raw = readSession(APPROVAL_KEY);
  if (raw === null) return PENDING_RECORD;
  try {
    const parsed = JSON.parse(raw) as Partial<ApprovalRecord>;
    const status = parsed.status;
    if (status === 'APPROVED' || status === 'REJECTED') {
      return { status, decidedAt: typeof parsed.decidedAt === 'string' ? parsed.decidedAt : null };
    }
  } catch {
    // Unreadable value: start again from PENDING.
  }
  return PENDING_RECORD;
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
  /** Ticked WARN groups (HA-2). Off by default. */
  tickedIds: string[];
  /** HA-3: a tick change sends a decided approval back to PENDING. */
  toggleTick: (groupId: string) => void;
  /** HA-1: stays PENDING until Approve or Reject. Only a record in this browser. */
  approvalStatus: ApprovalStatus;
  approvalDecidedAt: string | null;
  approve: () => void;
  reject: () => void;
  /** HA-6: a new file clears the ticks and sends the approval back to PENDING. */
  clearDecision: () => void;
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
  const [tickedIds, setTickedState] = useState<string[]>(() => storedTicks());
  const [approval, setApprovalState] = useState<ApprovalRecord>(() => storedApproval());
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
    const saveApproval = (next: ApprovalRecord) => {
      writeSession(APPROVAL_KEY, next.status === 'PENDING' ? null : JSON.stringify(next));
      setApprovalState(next);
    };
    const saveTicks = (next: string[]) => {
      writeSession(TICKED_KEY, next.length === 0 ? null : JSON.stringify(next));
      setTickedState(next);
    };
    const setSource = (next: DataSource) => {
      if (next !== source) {
        // HA-6: a new file or new data starts again from PENDING with no ticks.
        saveTicks(resetApproval().ticked_high_risk);
        saveApproval(PENDING_RECORD);
      }
      writeSession(SOURCE_KEY, next);
      setSourceState(next);
    };
    const setBudgetUsd = (next: number | null) => {
      const usable = next !== null && Number.isFinite(next) ? next : null;
      writeSession(BUDGET_KEY, usable === null ? null : String(usable));
      // HA-6: a new budget sends a decided approval back to PENDING.
      if (usable !== budgetUsd && approval.status !== 'PENDING') saveApproval(PENDING_RECORD);
      setBudgetState(usable);
    };
    const setPlanChoice = (next: PlanChoice) => {
      writeSession(PLAN_KEY, next);
      setPlanChoiceState(next);
    };
    const toggleTick = (groupId: string) => {
      const next = tickedIds.includes(groupId)
        ? tickedIds.filter((id) => id !== groupId)
        : [...tickedIds, groupId];
      saveTicks(next);
      if (approval.status !== 'PENDING') saveApproval(PENDING_RECORD);
    };
    const clearDecision = () => {
      if (tickedIds.length > 0) saveTicks([]);
      if (approval.status !== 'PENDING') saveApproval(PENDING_RECORD);
    };
    const decide = (status: ApprovalStatus) =>
      saveApproval({ status, decidedAt: new Date().toISOString() });
    return {
      currency,
      setCurrency,
      source,
      setSource,
      budgetUsd,
      setBudgetUsd,
      planChoice,
      setPlanChoice,
      tickedIds,
      toggleTick,
      approvalStatus: approval.status,
      approvalDecidedAt: approval.decidedAt,
      approve: () => decide('APPROVED'),
      reject: () => decide('REJECTED'),
      clearDecision,
      results: data?.results ?? null,
      modelInfo: data?.modelInfo ?? null,
      resultsMissing: data?.resultsMissing ?? false,
      modelInfoMissing: data?.modelInfoMissing ?? false,
      loading: data === null,
    };
  }, [currency, source, budgetUsd, planChoice, tickedIds, approval, data]);

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext);
  if (value === null) throw new Error('useAppState must be used inside AppStateProvider');
  return value;
}
