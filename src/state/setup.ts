import type { GridSpec, VariantSelection } from '../core/types';
import type { Orientation } from '../config/variants';
import type { BoardsPerPage } from '../pdf/geometry';
import { DEFAULT_TIER_ID, getTier, hasTier } from '../config/tiers';
import {
  DEFAULT_SELECTION,
  MAX_BATCH,
  MIN_BATCH,
  defaultSelectionFor,
  normalizeGrid,
  normalizeSelection,
} from '../config/variants';

/**
 * The selection-flow state: everything a parent chooses before a batch exists.
 * It is plain data so it can be persisted verbatim (see `state/storage.ts`).
 */

/**
 * What the parent wants out of this batch.
 *
 * Two separate jobs, not one job with a "both" checkbox: playing is a single
 * board on screen, printing is a stack of pages. Mixing them in one mode made
 * the controls ambiguous — how many boards? which page layout? — so each mode
 * now asks only what it needs.
 */
export type OutputMode = 'screen' | 'print';

export interface SetupState {
  tierId: string;
  gridRows: number;
  gridCols: number;
  variants: VariantSelection;
  count: number;
  mode: OutputMode;
  orientation: Orientation;
  /** How many grids share one printed sheet. */
  boardsPerPage: BoardsPerPage;
  /** Empty string means "randomise every time". */
  seed: string;
}

export function setupGrid(setup: SetupState): GridSpec {
  return { rows: setup.gridRows, cols: setup.gridCols };
}

/**
 * The variants a mode actually produces.
 *
 * Printing is a sheet of paper: there is nobody standing at it to be told a
 * different order, so a printed board is always solved in ascending order. The
 * order setting therefore belongs to screen practice only — and this function
 * is where that rule is enforced, so the board and the preview can never
 * disagree about it.
 */
export function variantsForMode(setup: SetupState): VariantSelection {
  if (setup.mode === 'print') return { ...setup.variants, order: 'forward' };
  return setup.variants;
}

export function defaultSetup(): SetupState {
  const tier = getTier(DEFAULT_TIER_ID);
  return {
    tierId: tier.id,
    gridRows: tier.defaultGrid.rows,
    gridCols: tier.defaultGrid.cols,
    variants: defaultSelectionFor(tier),
    count: 8,
    mode: 'screen',
    orientation: 'landscape',
    boardsPerPage: 4,
    seed: '',
  };
}

/**
 * Re-derive a selection for a new tier.
 *
 * Choices the new tier still allows are kept; the rest fall back to the nearest
 * legal value (see `normalizeSelection`). This is what makes tier switching feel
 * like adjusting a dial rather than resetting the form.
 */
export function applyTier(setup: SetupState, tierId: string): SetupState {
  const tier = getTier(tierId);
  const variants = normalizeSelection(tier, setup.variants);
  const grid = normalizeGrid(tier, setupGrid(setup));
  return {
    ...setup,
    tierId: tier.id,
    gridRows: grid.rows,
    gridCols: grid.cols,
    variants,
  };
}

/** Clamp everything that must stay in range, e.g. after loading a stale save. */
export function sanitizeSetup(input: Partial<SetupState> | undefined): SetupState {
  const base = defaultSetup();
  if (!input) return base;

  const tierId = hasTier(input.tierId as string) ? (input.tierId as string) : base.tierId;
  const count = Number(input.count);
  const next: SetupState = {
    ...base,
    tierId,
    gridRows: input.gridRows ?? base.gridRows,
    gridCols: input.gridCols ?? base.gridCols,
    variants: input.variants ? { ...DEFAULT_SELECTION, ...input.variants } : base.variants,
    // A stale save may contain NaN, Infinity or a non-numeric value. Passing
    // that through would generate zero boards and leave an empty panel.
    count: Number.isFinite(count) ? count : base.count,
    mode: input.mode === 'print' ? 'print' : 'screen',
    orientation: input.orientation === 'portrait' ? 'portrait' : 'landscape',
    boardsPerPage:
      input.boardsPerPage === 1 || input.boardsPerPage === 2 || input.boardsPerPage === 4
        ? input.boardsPerPage
        : base.boardsPerPage,
    seed: typeof input.seed === 'string' ? input.seed : '',
  };

  // Tier first (it may replace the grid and clamp variants), then clamp the
  // count, then keep the grid inside the tier's options.
  const withTier = applyTier(next, tierId);
  const grid = normalizeGrid(getTier(tierId), setupGrid(withTier));

  return {
    ...withTier,
    gridRows: grid.rows,
    gridCols: grid.cols,
    count: Math.min(MAX_BATCH, Math.max(MIN_BATCH, Math.floor(withTier.count))),
  };
}
