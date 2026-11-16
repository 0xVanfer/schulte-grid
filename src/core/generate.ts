import type { Cell, DifficultyTier, GridSpec, LevelBoard, VariantSelection } from './types';
import { Rng, randomSeed } from './rng';
import { placeCells } from './layout';
import {
  COLOR_INTENSITY,
  DEFAULT_INK,
  INTERFERENCE_PALETTE,
  SIZE_FRACTION,
  SIZE_INTENSITY,
  tokenFor,
} from '../config/tokens';
import { normalizeSelection, sequenceLengthFor } from '../config/variants';
import { gridKey } from '../config/tiers';

/**
 * Board generation.
 *
 * Pure: the same (tier, grid, variants, seed) always yields the same board. The
 * only non-deterministic field is `createdAt`, which is metadata and is never
 * rendered onto a board.
 */

/**
 * The solve order expressed as ordinals.
 * `forward` 1,2,3…   `reverse` N…3,2,1   `alternating` 1,N,2,N-1…
 */
export function buildSequence(length: number, order: VariantSelection['order']): number[] {
  const out: number[] = [];
  switch (order) {
    case 'forward':
      for (let i = 1; i <= length; i++) out.push(i);
      break;
    case 'reverse':
      for (let i = length; i >= 1; i--) out.push(i);
      break;
    case 'alternating': {
      let lo = 1;
      let hi = length;
      while (lo <= hi) {
        out.push(lo++);
        if (lo <= hi) out.push(hi--);
      }
      break;
    }
  }
  return out;
}

/**
 * Pick which physical cells carry a value, and in which order they are hunted.
 *
 * The **step** is the position in the hunt; the **value** is what the cell
 * shows. Keeping the two apart is what makes the order modes mean anything:
 * with the reverse order the first cell to find shows the largest value, and
 * with the alternating order you go small, large, small, large. (Deriving the
 * label from the step instead would make every mode hunt 1, 2, 3 … and only
 * shuffle the board differently.)
 */
function assignValues(
  cellCount: number,
  sequence: number[],
  rng: Rng,
): Array<{ cellIndex: number; step: number; value: number }> {
  const order = rng.shuffle(Array.from({ length: cellCount }, (_, i) => i));
  return sequence.map((value, i) => ({
    cellIndex: order[i] as number,
    step: i + 1,
    value,
  }));
}

export interface GenerateOptions {
  tier: DifficultyTier;
  grid: GridSpec;
  variants: VariantSelection;
  seed: string;
  /** Overrides the auto-generated level id; mainly for tests. */
  id?: string;
  createdAt?: string;
}

/** Generate a single board. */
export function generateBoard(options: GenerateOptions): LevelBoard {
  const { tier, grid, variants, seed } = options;
  const rng = new Rng(seed);
  const selection = normalizeSelection(tier, variants);

  const placed = placeCells(selection.layout, grid);
  const totalCells = placed.length;
  const length = sequenceLengthFor(tier, grid, selection.density);

  const assignment = assignValues(totalCells, buildSequence(length, selection.order), rng);
  const byCell = new Map<number, { step: number; value: number }>();
  for (const { cellIndex, step, value } of assignment) byCell.set(cellIndex, { step, value });

  const usesColor = selection.color !== 'none';
  const palette = INTERFERENCE_PALETTE.slice();
  const colorFraction = COLOR_INTENSITY[selection.color];
  const sizeFraction = SIZE_FRACTION[selection.size];
  const sizeRange = selection.size === 'none' ? null : SIZE_INTENSITY[selection.size];

  const cells: Cell[] = placed.map((p, index) => {
    const assigned = byCell.get(index);
    const step = assigned?.step ?? 0;
    const value = assigned?.value ?? 0;
    const isTarget = step > 0;

    // Interference is applied to targets and fillers alike and is drawn
    // independently of `ordinal`, so neither colour nor font size can be used to
    // shortcut the sequence. See `assertNoOrderLeak` in the test suite.
    const colorIndex = usesColor && rng.bool(colorFraction)
      ? rng.int(palette.length)
      : -1;

    // Size interference is drawn from its own share of the board, so it works
    // with the colour interference switched off.
    let fontScale = 1;
    if (sizeRange && rng.bool(sizeFraction)) {
      fontScale = rng.range(sizeRange.min, sizeRange.max);
    }

    return {
      id: index,
      step,
      label: isTarget ? tokenFor(value, selection.content) : null,
      cx: p.cx,
      cy: p.cy,
      rx: p.rx,
      ry: p.ry,
      frame: p.frame,
      fontScale,
      colorIndex,
    };
  });

  return {
    // Ids are derived from the seed, so re-running the same seed reproduces the
    // same ids — consistent with "deterministic given the same level seed".
    id: options.id ?? `${tier.id}-${gridKey(grid)}-${seed}`.replace(/[^a-zA-Z0-9-]/g, '_'),
    seed,    createdAt: options.createdAt ?? new Date().toISOString(),
    tierId: tier.id,
    grid,
    sequenceLength: length,
    variants: selection,
    palette,
    usesColor,
    cells,
  };
}

/** Ink colour for a cell on a board. */
export function cellInk(board: LevelBoard, cell: Cell): string {
  if (cell.colorIndex < 0) return DEFAULT_INK;
  return board.palette[cell.colorIndex % board.palette.length] as string;
}

export interface BatchOptions {
  tier: DifficultyTier;
  grid: GridSpec;
  variants: VariantSelection;
  /** 1..24. */
  count: number;
  /**
   * Base seed for the batch. When omitted each level gets its own random seed,
   * so successive batches are never identical. When supplied, level `i` uses
   * `${baseSeed}#${i}` and the whole batch is reproducible.
   */
  baseSeed?: string;
  /**
   * Per-board seed overrides, indexed like the batch. A board the parent
   * explicitly asked to re-roll gets its own seed here, which is how "another
   * board" can differ from the seeded batch it came from.
   */
  seeds?: readonly (string | undefined)[];
}

/** Generate a batch of up to 24 boards. */
export function generateBatch(options: BatchOptions): LevelBoard[] {
  const count = Math.max(1, Math.min(24, Math.floor(options.count)));
  const base = options.baseSeed;
  const out: LevelBoard[] = [];
  for (let i = 0; i < count; i++) {
    const seed = options.seeds?.[i] ?? (base ? `${base}#${i}` : randomSeed());
    out.push(
      generateBoard({
        tier: options.tier,
        grid: options.grid,
        variants: options.variants,
        seed,
      }),
    );
  }
  return out;
}
