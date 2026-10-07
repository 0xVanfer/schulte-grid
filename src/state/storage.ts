import type { VariantSelection } from '../core/types';
import type { SetupState } from './setup';

/**
 * Local-only persistence.
 *
 * There is no account system (spec §3.3, §8). Results and the last-used setup
 * live in `localStorage`, guarded so a disabled/full storage quota degrades to
 * an in-memory session rather than throwing.
 */

const STORAGE_KEY = 'schulte-grid:v1';

export interface ResultEntry {
  id: string;
  boardId: string;
  tierId: string;
  /** "4x5" style grid key. */
  grid: string;
  variants: VariantSelection;
  /** Duration in milliseconds. */
  durationMs: number;
  mistakes: number;
  completedAt: string;
}

export interface StoredState {
  results: ResultEntry[];
  /** Last-used selection flow, restored on reload. */
  lastSetup?: SetupState;
}

const EMPTY: StoredState = { results: [] };
const MAX_RESULTS = 100;

let memoryFallback: StoredState | null = null;

function canUseStorage(): boolean {
  try {
    const k = '__schulte_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function loadState(): StoredState {
  if (memoryFallback) return memoryFallback;
  if (!canUseStorage()) return { ...EMPTY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as StoredState;
    return {
      results: Array.isArray(parsed.results) ? parsed.results : [],
      lastSetup: parsed.lastSetup,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveState(state: StoredState): void {
  const trimmed: StoredState = {
    ...state,
    results: state.results.slice(0, MAX_RESULTS),
  };
  if (!canUseStorage()) {
    memoryFallback = trimmed;
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    memoryFallback = trimmed;
  }
}

export function recordResult(entry: ResultEntry): ResultEntry[] {
  const state = loadState();
  const results = [entry, ...state.results].slice(0, MAX_RESULTS);
  saveState({ ...state, results });
  return results;
}

export function clearResults(): void {
  const state = loadState();
  saveState({ ...state, results: [] });
}

/** Best (fastest) duration recorded for a tier + grid, or null. */
export function bestFor(results: ResultEntry[], tierId: string, grid: string): number | null {
  let best: number | null = null;
  for (const r of results) {
    if (r.tierId !== tierId || r.grid !== grid) continue;
    if (best === null || r.durationMs < best) best = r.durationMs;
  }
  return best;
}
