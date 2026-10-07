import type {
  DifficultyTier,
  GridSpec,
  InterferenceLevel,
  LayoutShape,
  ContentType,
  OrderMode,
  DensityMode,
  TierId,
} from '../core/types';

/**
 * THE difficulty configuration.
 *
 * This file is the single source of truth for how hard a tier is. The UI renders
 * its controls from these declarations and the generator validates against
 * `constraints`, so retuning the ladder never touches core logic.
 *
 * To add a tier: append an entry here. To retune one: edit its entry.
 * Nothing else in `src/` needs to change.
 */

/** Shorthand for the "everything" interference ladder. */
const ALL_INTERFERENCE: InterferenceLevel[] = ['none', 'mild', 'strong'];
const MILD_INTERFERENCE: InterferenceLevel[] = ['none', 'mild'];
const NO_INTERFERENCE: InterferenceLevel[] = ['none'];

const ALL_CONTENTS: ContentType[] = ['numbers', 'letters', 'symbols'];
const BASIC_CONTENTS: ContentType[] = ['numbers', 'letters'];

const ALL_ORDERS: OrderMode[] = ['forward', 'reverse', 'alternating'];
const BASIC_ORDERS: OrderMode[] = ['forward', 'reverse'];

const ALL_LAYOUTS: LayoutShape[] = ['rectangular', 'circular', 'hexagonal', 'scattered'];
const BASIC_LAYOUTS: LayoutShape[] = ['rectangular', 'circular'];

const BOTH_DENSITIES: DensityMode[] = ['full', 'reduced'];

/** Square grid options from a list of side lengths. */
function squares(sizes: number[]): GridSpec[] {
  return sizes.map((n) => ({ rows: n, cols: n }));
}

export const DIFFICULTY_TIERS: readonly DifficultyTier[] = [
  {
    id: 'starter',
    sortIndex: 0,
    defaultGrid: { rows: 3, cols: 3 },
    gridOptions: squares([2, 3]),
    reducedFillRatio: 0.5,
    constraints: {
      contents: BASIC_CONTENTS,
      orders: ['forward'],
      colorLevels: NO_INTERFERENCE,
      sizeLevels: NO_INTERFERENCE,
      layouts: ['rectangular'],
      densities: BOTH_DENSITIES,
      allowNonSquare: false,
    },
  },
  {
    id: 'beginner',
    sortIndex: 1,
    defaultGrid: { rows: 4, cols: 4 },
    gridOptions: squares([3, 4]),
    reducedFillRatio: 0.6,
    constraints: {
      contents: BASIC_CONTENTS,
      orders: BASIC_ORDERS,
      colorLevels: MILD_INTERFERENCE,
      sizeLevels: MILD_INTERFERENCE,
      layouts: BASIC_LAYOUTS,
      densities: BOTH_DENSITIES,
      allowNonSquare: false,
    },
  },
  {
    id: 'intermediate',
    sortIndex: 2,
    defaultGrid: { rows: 5, cols: 5 },
    gridOptions: squares([4, 5, 6]),
    reducedFillRatio: 0.65,
    constraints: {
      contents: ALL_CONTENTS,
      orders: ALL_ORDERS,
      colorLevels: MILD_INTERFERENCE,
      sizeLevels: MILD_INTERFERENCE,
      layouts: ['rectangular', 'circular', 'hexagonal'],
      densities: BOTH_DENSITIES,
      allowNonSquare: false,
    },
  },
  {
    id: 'advanced',
    sortIndex: 3,
    defaultGrid: { rows: 6, cols: 6 },
    gridOptions: squares([6, 7]),
    reducedFillRatio: 0.7,
    constraints: {
      contents: ALL_CONTENTS,
      orders: ALL_ORDERS,
      colorLevels: ALL_INTERFERENCE,
      sizeLevels: ALL_INTERFERENCE,
      layouts: ALL_LAYOUTS,
      densities: BOTH_DENSITIES,
      allowNonSquare: false,
    },
  },
  {
    id: 'expert',
    sortIndex: 4,
    defaultGrid: { rows: 8, cols: 8 },
    // The only tier with non-square boards: 8x10 and 10x8 hold 80 cells without
    // pushing the player past a 90-cell square.
    gridOptions: [...squares([8, 9]), { rows: 8, cols: 10 }, { rows: 10, cols: 8 }],
    reducedFillRatio: 0.75,
    constraints: {
      contents: ALL_CONTENTS,
      orders: ALL_ORDERS,
      colorLevels: ALL_INTERFERENCE,
      sizeLevels: ALL_INTERFERENCE,
      layouts: ALL_LAYOUTS,
      densities: BOTH_DENSITIES,
      allowNonSquare: true,
    },
  },
];

export const DEFAULT_TIER_ID: TierId = 'intermediate';

export function getTier(id: TierId): DifficultyTier {
  const tier = DIFFICULTY_TIERS.find((t) => t.id === id);
  if (!tier) throw new Error(`Unknown difficulty tier: ${id}`);
  return tier;
}

export function hasTier(id: TierId): boolean {
  return DIFFICULTY_TIERS.some((t) => t.id === id);
}

export function gridKey(g: GridSpec): string {
  return `${g.rows}x${g.cols}`;
}

export function isSameGrid(a: GridSpec, b: GridSpec): boolean {
  return a.rows === b.rows && a.cols === b.cols;
}

/** Number of physical cells a grid contains. */
export function cellCount(g: GridSpec): number {
  return g.rows * g.cols;
}
