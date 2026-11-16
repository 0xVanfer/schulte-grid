import type { ContentType } from '../core/types';

/**
 * Vocabulary and colour data for the generator.
 *
 * Print-safety note: PDF export maps text to the standard Helvetica font, whose
 * glyph repertoire is WinAnsi. Numbers and letters use plain ASCII, so they
 * always survive the trip through the PDF unchanged.
 */

/**
 * Interference palette. Chosen to stay distinguishable for the common forms of
 * colour-vision deficiency and to stay legible when a page is printed on a
 * colour printer. `usesColor` boards always preserve these values in the PDF.
 */
export const INTERFERENCE_PALETTE: readonly string[] = [
  '#c62828', // red
  '#1565c0', // blue
  '#2e7d32', // green
  '#ef6c00', // orange
  '#6a1b9a', // purple
  '#00838f', // teal
  '#ad1457', // magenta
  '#4e342e', // brown
];

/** Ink used for every non-interfered cell. Near-black, prints cleanly. */
export const DEFAULT_INK = '#111111';

/** Structural stroke for cell frames — light enough not to compete with glyphs. */
export const FRAME_STROKE = '#9aa0a6';

/** Base fraction of cells that receive colour interference styling. */
export const COLOR_INTENSITY = { none: 0, mild: 0.28, strong: 0.55 } as const;

/**
 * Base fraction of cells that receive size interference styling.
 *
 * Its own share of the board, independent of the colour one: turning colour
 * interference off must not quietly turn size interference off with it.
 */
export const SIZE_FRACTION = { none: 0, mild: 0.28, strong: 0.55 } as const;

/** Base font-size multipliers for size interference. */
export const SIZE_INTENSITY = {
  none: 1,
  mild: { min: 0.84, max: 1.2 },
  strong: { min: 0.66, max: 1.38 },
} as const;

/* ------------------------------------------------------------------ */
/* Content tokens                                                      */
/* ------------------------------------------------------------------ */

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Token for the 1-based ordinal `n` of a `letters` board.
 * Beyond 26 it continues A..Z, AA, AB, ... (spreadsheet-style), so 81-cell
 * boards stay unambiguous.
 */
export function letterToken(n: number): string {
  if (n <= 26) return LETTERS[n - 1] as string;
  let k = n - 1;
  let out = '';
  do {
    out = LETTERS[k % 26] + out;
    k = Math.floor(k / 26) - 1;
  } while (k >= 0);
  return out;
}

/** Token for the 1-based ordinal `n` of a `numbers` board. */
export function numberToken(n: number): string {
  return String(n);
}

/** The text a cell shows for the 1-based ordinal `n`. */
export function tokenFor(n: number, content: ContentType): string {
  return content === 'letters' ? letterToken(n) : numberToken(n);
}
