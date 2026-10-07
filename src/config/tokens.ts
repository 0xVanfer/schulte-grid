import type { SymbolFill, SymbolShape, ContentType } from '../core/types';

/**
 * Vocabulary and colour data for the generator.
 *
 * Print-safety note: PDF export maps text to the standard Helvetica font, whose
 * glyph repertoire is WinAnsi. Anything outside WinAnsi (Greek letters, emoji,
 * geometric shapes) would be dropped or replaced in the PDF. So:
 *
 *   - numbers / letters use plain ASCII, always safe;
 *   - symbols are drawn as **vector paths** generated in code, so they render
 *     identically on screen and in print at any resolution;
 *   - the small set of textual symbols below is restricted to WinAnsi.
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

/** Base fraction of cells that receive interference styling. */
export const COLOR_INTENSITY = { none: 0, mild: 0.28, strong: 0.55 } as const;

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
 * WinAnsi-safe textual symbols. Deliberately conservative — anything outside
 * this set is unreliable in the exported PDF.
 */
const TEXT_SYMBOLS = [
  '!', '"', '#', '$', '%', '&', "'", '(', ')', '*', '+', ',', '-', '.', '/',
  ':', ';', '<', '=', '>', '?', '@', '[', '\\', ']', '^', '_', '`', '{', '|',
  '}', '~', '¡', '¢', '£', '¤', '¥', '§', '©', '®', '°', '±', '¶', '·',
  '»', '¼', '½', '¾', '¿', '×', '÷', '¬', '√', 'µ',
] as const;

/**
 * Rotations that produce a genuinely different outline for each shape.
 *
 * Rotationally symmetric shapes get only one, otherwise the pool would contain
 * duplicates — a rotated circle is still a circle. The chosen angles give enough
 * distinct silhouettes that a full 9 × 9 symbol board (81 cells) is drawn
 * entirely with vectors, with no fall-back to text.
 */
const SHAPE_ROTATIONS: Record<SymbolShape, readonly number[]> = {
  circle: [0],
  ring: [0],
  square: [0, 45, 22.5],
  diamond: [0, 45],
  triangle: [0, 45],
  triangleDown: [0, 45],
  pentagon: [0, 36, 72],
  hexagon: [0, 30, 60],
  heptagon: [0, 25.7],
  octagon: [0, 22.5, 45],
  star5: [0, 45, 20],
  star6: [0, 30],
  cross: [0],
  plus: [0],
};

/** Procedural vector shapes available for `content: 'symbols'`. */
export const SYMBOL_SHAPES: readonly SymbolShape[] = Object.keys(
  SHAPE_ROTATIONS,
) as SymbolShape[];

export const SYMBOL_FILLS: readonly SymbolFill[] = ['solid', 'outline', 'leftHalf'];

export interface SymbolToken {
  kind: 'vector';
  shape: SymbolShape;
  fill: SymbolFill;
  rotation: number;
}

export interface TextToken {
  kind: 'text';
  text: string;
}

export type Token = SymbolToken | TextToken;

/**
 * Pool of distinct symbol tokens: every vector shape × rotation × fill, plus the
 * WinAnsi text symbols. Built once at module load.
 *
 * Vector glyphs come first so a board is entirely vector whenever it fits — best
 * print fidelity, and immune to font substitution. Only very large boards spill
 * into the text symbols.
 */
export const SYMBOL_POOL: readonly Token[] = (() => {
  const vector: SymbolToken[] = [];
  for (const shape of SYMBOL_SHAPES) {
    for (const rotation of SHAPE_ROTATIONS[shape]) {
      for (const fill of SYMBOL_FILLS) {
        vector.push({ kind: 'vector', shape, fill, rotation });
      }
    }
  }
  const text: TextToken[] = TEXT_SYMBOLS.map((t) => ({ kind: 'text', text: t }));
  return [...vector, ...text];
})();

/** Token for the 1-based ordinal `n` of a `symbols` board. Cycles if n is huge. */
export function symbolToken(n: number): Token {
  const idx = ((n - 1) % SYMBOL_POOL.length + SYMBOL_POOL.length) % SYMBOL_POOL.length;
  return SYMBOL_POOL[idx] as Token;
}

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

export function tokenFor(n: number, content: ContentType): Token {
  switch (content) {
    case 'numbers':
      return { kind: 'text', text: numberToken(n) };
    case 'letters':
      return { kind: 'text', text: letterToken(n) };
    case 'symbols':
      return symbolToken(n);
  }
}
