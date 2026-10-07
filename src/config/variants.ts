import type {
  ContentType,
  DifficultyTier,
  DensityMode,
  GridSpec,
  InterferenceLevel,
  LayoutShape,
  OrderMode,
  VariantCategory,
  VariantSelection,
} from '../core/types';
import { cellCount, gridKey, isSameGrid } from './tiers';

/**
 * The variant catalog.
 *
 * Variants are *selections inside a tier*, not grid definitions: the user picks a
 * tier and then composes independent toggles. This module owns the ordered value
 * list per category (used to render the UI), the per-tier defaults, and
 * `normalizeSelection`, the single gate that guarantees a selection is legal for
 * its tier before a board is ever generated.
 */

export interface VariantCategoryDef<T extends string = string> {
  category: VariantCategory;
  /** Ordered values, weakest/most-common first. Drives control order. */
  values: readonly T[];
}

/** Ordered value lists — the UI iterates these directly. */
export const VARIANT_CATALOG: readonly VariantCategoryDef[] = [
  { category: 'content', values: ['numbers', 'letters', 'symbols'] },
  { category: 'order', values: ['forward', 'reverse', 'alternating'] },
  { category: 'color', values: ['none', 'mild', 'strong'] },
  { category: 'size', values: ['none', 'mild', 'strong'] },
  { category: 'layout', values: ['rectangular', 'circular', 'hexagonal', 'scattered'] },
  { category: 'density', values: ['full', 'reduced'] },
] as const;

export const CATEGORY_ORDER: readonly VariantCategory[] = VARIANT_CATALOG.map((c) => c.category);

/** Baseline selection before any tier is applied. */
export const DEFAULT_SELECTION: VariantSelection = {
  content: 'numbers',
  order: 'forward',
  color: 'none',
  size: 'none',
  layout: 'rectangular',
  density: 'full',
};

/**
 * Never produce fewer targets than this, even in reduced density.
 * Three is the smallest hunt that still reads as a hunt — two targets is just a
 * coin toss, and the floor has to sit below the smallest grid (2×2) or reduced
 * density would silently be identical to full density there.
 */
export const MIN_SEQUENCE_LENGTH = 3;

/** Batch size bounds (spec §3.1 step 3). */
export const MIN_BATCH = 1;
export const MAX_BATCH = 24;

/** Number of levels that fit on one printed page, by orientation. */
export const LEVELS_PER_PAGE = {
  portrait: 1,
  landscape: 4,
} as const;

export type Orientation = keyof typeof LEVELS_PER_PAGE;

export const ORIENTATIONS: readonly Orientation[] = ['portrait', 'landscape'];

/* ------------------------------------------------------------------ */
/* Constraint resolution                                               */
/* ------------------------------------------------------------------ */

/**
 * Rank used to degrade gracefully. Ordered weakest → strongest, so when a tier
 * forbids the chosen value we fall back to the strongest value it still allows
 * rather than resetting all the way to the weakest.
 */
const RANKS: Record<string, number> = {
  none: 0,
  mild: 1,
  strong: 2,
  full: 0,
  reduced: 1,
  rectangular: 0,
  circular: 1,
  hexagonal: 2,
  scattered: 3,
  numbers: 0,
  letters: 1,
  symbols: 2,
  forward: 0,
  reverse: 1,
  alternating: 2,
};

function rank(v: string): number {
  return RANKS[v] ?? 0;
}

/**
 * Keep `preferred` if the tier allows it; otherwise take the closest allowed
 * value — at or below the preferred rank, else the lowest available.
 */
function pickAllowed<T extends string>(preferred: T, allowed: readonly T[], fallback: T): T {
  if (allowed.length === 0) return fallback;
  if (allowed.includes(preferred)) return preferred;
  const p = rank(preferred);
  const below = allowed.filter((v) => rank(v) <= p);
  if (below.length > 0) {
    return below.reduce((best, v) => (rank(v) > rank(best) ? v : best), below[0] as T);
  }
  return allowed.reduce((best, v) => (rank(v) < rank(best) ? v : best), allowed[0] as T);
}

/**
 * Coerce any selection into one that is legal for `tier`.
 *
 * Called on every generation and whenever the tier changes. This is what lets
 * the UI keep a user's choices when they switch to a tier that supports more:
 * we take the tier default only for categories the new tier forbids.
 */
export function normalizeSelection(
  tier: DifficultyTier,
  selection: VariantSelection,
): VariantSelection {
  const c = tier.constraints;
  return {
    content: pickAllowed<ContentType>(selection.content, c.contents, 'numbers'),
    order: pickAllowed<OrderMode>(selection.order, c.orders, 'forward'),
    color: pickAllowed<InterferenceLevel>(selection.color, c.colorLevels, 'none'),
    size: pickAllowed<InterferenceLevel>(selection.size, c.sizeLevels, 'none'),
    layout: pickAllowed<LayoutShape>(selection.layout, c.layouts, 'rectangular'),
    density: pickAllowed<DensityMode>(selection.density, c.densities, 'full'),
  };
}

/** The selection a tier starts from when nothing else is known. */
export function defaultSelectionFor(tier: DifficultyTier): VariantSelection {
  return normalizeSelection(tier, { ...DEFAULT_SELECTION });
}

/**
 * Options actually offered for a category within a tier.
 *
 * Returned as plain strings: the UI only needs to render and compare them, and
 * `setVariant` writes them back through one widening cast.
 */
export function allowedValues(
  tier: DifficultyTier,
  category: VariantCategory,
): readonly string[] {
  const c = tier.constraints;
  switch (category) {
    case 'content':
      return c.contents;
    case 'order':
      return c.orders;
    case 'color':
      return c.colorLevels;
    case 'size':
      return c.sizeLevels;
    case 'layout':
      return c.layouts;
    case 'density':
      return c.densities;
  }
}

/** Coerce an arbitrary grid choice to one the tier allows. */
export function normalizeGrid(tier: DifficultyTier, grid: GridSpec | null): GridSpec {
  if (grid && tier.gridOptions.some((g) => isSameGrid(g, grid))) return grid;
  return tier.defaultGrid;
}

/**
 * How many cells a board of this tier/grid/density actually asks the player to
 * find. Reduced density keeps the physical grid but blanks part of it.
 */
export function sequenceLengthFor(
  tier: DifficultyTier,
  grid: GridSpec,
  density: DensityMode,
): number {
  const total = cellCount(grid);
  if (density === 'full') return total;
  const filled = Math.round(total * tier.reducedFillRatio);
  return Math.max(MIN_SEQUENCE_LENGTH, Math.min(total, filled));
}

/** Human-readable "3 × 4" style label; intentionally not translated (it's maths). */
export function formatGrid(grid: GridSpec): string {
  return `${grid.rows} × ${grid.cols}`;
}

export { gridKey };
