/**
 * Core domain types.
 *
 * Everything in `src/config` is data; everything in `src/core` is pure logic that
 * consumes that data. Adding a tier, a variant, or a layout must never require
 * editing `src/core` — see README "Configuration layer".
 */

/* ------------------------------------------------------------------ */
/* Variant vocabulary                                                  */
/* ------------------------------------------------------------------ */

/** What glyphs fill the cells. */
export type ContentType = 'numbers' | 'letters' | 'symbols';

/** The order in which the player must find cells. */
export type OrderMode = 'forward' | 'reverse' | 'alternating';

/**
 * How strongly a visual distractor is applied. `none` is off; `mild` and
 * `strong` differ in how many cells are affected and by how much.
 */
export type InterferenceLevel = 'none' | 'mild' | 'strong';

/** Board geometry family. `rectangular` covers both square and non-square. */
export type LayoutShape = 'rectangular' | 'circular' | 'hexagonal' | 'scattered';

/** Full grid (every cell numbered) vs. reduced (only some cells numbered). */
export type DensityMode = 'full' | 'reduced';

/** How the next target is communicated to the player. */
export type HintMode = 'off' | 'subtle' | 'explicit';

/** What the player gets for a wrong tap. */
export type FeedbackMode = 'off' | 'gentle' | 'strict';

/** A complete, composable set of variant choices. One value per category. */
export interface VariantSelection {
  content: ContentType;
  order: OrderMode;
  color: InterferenceLevel;
  size: InterferenceLevel;
  layout: LayoutShape;
  density: DensityMode;
}

export type VariantCategory = keyof VariantSelection;

/* ------------------------------------------------------------------ */
/* Difficulty tiers                                                    */
/* ------------------------------------------------------------------ */

export interface GridSpec {
  rows: number;
  cols: number;
}

/**
 * Hard limits a tier imposes. The UI uses these to disable impossible choices;
 * `normalizeSelection` uses them as a safety net so a stale selection can never
 * produce an invalid board.
 */
export interface TierConstraints {
  contents: ContentType[];
  orders: OrderMode[];
  colorLevels: InterferenceLevel[];
  sizeLevels: InterferenceLevel[];
  layouts: LayoutShape[];
  densities: DensityMode[];
  /** Tier permits rows !== cols. */
  allowNonSquare: boolean;
}

export type TierId = string;

export interface DifficultyTier {
  id: TierId;
  /** Stable ordering key for the UI. */
  sortIndex: number;
  defaultGrid: GridSpec;
  /** Selectable grid shapes, derived from the tier's size range. */
  gridOptions: GridSpec[];
  /**
   * When `density === 'reduced'`, this fraction of the grid still carries a
   * value. The remainder stay blank so a young child has fewer targets.
   */
  reducedFillRatio: number;
  constraints: TierConstraints;
}

/* ------------------------------------------------------------------ */
/* Generated levels                                                    */
/* ------------------------------------------------------------------ */

/** Rendering hint for one cell. All coordinates are normalised to the 0..1 box. */
export interface Cell {
  /** Index into `board.cells`. */
  id: number;
  /** 1-based position in the solve sequence. Blank filler cells use 0. */
  step: number;
  /** Text token, or `null` for blank filler cells. */
  label: string | null;
  /** Vector glyph for `content === 'symbols'`; drawn as paths, never as font text. */
  glyph: GlyphSpec | null;
  /** Centre point, normalised. */
  cx: number;
  cy: number;
  /** Half-extents, normalised. */
  rx: number;
  ry: number;
  /** Shape used to draw the cell frame. */
  frame: 'square' | 'circle' | 'hexagon';
  /** Multiplier applied to the base font size. */
  fontScale: number;
  /** Index into `board.palette`, or `-1` for plain ink. */
  colorIndex: number;
}

export interface GlyphSpec {
  /** Procedural shape identity. */
  shape: SymbolShape;
  /** Fill treatment. */
  fill: SymbolFill;
  /** Rotation in degrees. */
  rotation: number;
}

export interface LevelBoard {
  /** Unique per generated level. */
  id: string;
  /** Seed that fully determines the layout and styling. */
  seed: string;
  /** ISO-8601 creation time. Metadata only — never printed, never affects layout. */
  createdAt: string;
  tierId: TierId;
  grid: GridSpec;
  /** Number of cells the player must find (excludes blank filler). */
  sequenceLength: number;
  variants: VariantSelection;
  /** Resolved colours, used only when `usesColor` is true. */
  palette: string[];
  usesColor: boolean;
  cells: Cell[];
}

/* ------------------------------------------------------------------ */
/* Procedural symbol vocabulary                                        */
/* ------------------------------------------------------------------ */

export type SymbolShape =
  | 'circle'
  | 'ring'
  | 'square'
  | 'diamond'
  | 'triangle'
  | 'triangleDown'
  | 'pentagon'
  | 'hexagon'
  | 'heptagon'
  | 'octagon'
  | 'star5'
  | 'star6'
  | 'cross'
  | 'plus';

export type SymbolFill = 'solid' | 'outline' | 'leftHalf';

export type { GridSpec as Grid };
