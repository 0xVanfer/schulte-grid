import type { Cell, LevelBoard } from '../core/types';
import { cellInk } from '../core/generate';
import { FRAME_STROKE } from '../config/tokens';
import { framePath, layoutAspect } from '../core/layout';

/**
 * The single render model.
 *
 * Both consumers — the on-screen React board and the PDF exporter — derive their
 * output from `prepareBoard`, so a board looks identical on a phone and on paper.
 * Coordinates here are in an abstract "viewBox" space (short side = 1000 units);
 * each consumer scales it to its own destination.
 */

/** Short side of the render space, in abstract units. */
export const BASE_UNITS = 1000;
/** Breathing room between the outermost frame and the edge of the board. */
export const BOARD_PADDING = 10;

/**
 * Fraction of the font size to shift the text baseline down by so the glyph is
 * optically centred on the cell. Used identically by the markup builder and the
 * React board, which is what keeps screen and print in register.
 */
export const CAP_CENTER_OFFSET = 0.35;

export interface RenderCell {
  cell: Cell;
  /** Centre in viewBox units. */
  x: number;
  y: number;
  rx: number;
  ry: number;
  framePath: string;
  frameStroke: number;
  fontSize: number;
  ink: string;
}

export interface PreparedBoard {
  board: LevelBoard;
  /** viewBox width / height in abstract units. */
  width: number;
  height: number;
  cells: RenderCell[];
}

/** width / height of the board, so each layout keeps the cell shape it intends. */
export function boardAspect(board: LevelBoard): number {
  return layoutAspect(board.variants.layout, board.grid);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Pre-compute every drawable value for a board. */
export function prepareBoard(board: LevelBoard): PreparedBoard {
  const aspect = boardAspect(board);
  const unit = BASE_UNITS - 2 * BOARD_PADDING;
  const contentW = unit * aspect;
  const contentH = unit;
  const padX = BOARD_PADDING * aspect;
  const padY = BOARD_PADDING;
  const width = contentW + 2 * padX;
  const height = contentH + 2 * padY;

  const cells: RenderCell[] = board.cells.map((cell) => {
    const x = padX + cell.cx * contentW;
    const y = padY + cell.cy * contentH;
    const rx = cell.rx * contentW;
    const ry = cell.ry * contentH;
    const half = Math.min(rx, ry);

    // Frame weight tracks cell size so a 3x3 and a 9x9 look equally deliberate.
    const frameStroke = clamp(half * 2 * 0.028, 1.1, 3.6);

    // Rectangular cells butt against their neighbours; pull them in by half a
    // stroke so shared edges do not double up into a heavier line.
    const inset = cell.frame === 'square' ? frameStroke / 2 : 0;

    const fontSize = half * 2 * 0.62 * cell.fontScale;

    return {
      cell,
      x,
      y,
      rx: rx - inset,
      ry: ry - inset,
      framePath: framePath(cell.frame, rx - inset, ry - inset),
      frameStroke,
      fontSize,
      ink: cellInk(board, cell),
    };
  });

  return { board, width, height, cells };
}

/* ------------------------------------------------------------------ */
/* Markup builder (static rendering: PDF pages and print thumbnails)   */
/* ------------------------------------------------------------------ */

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * A standalone, self-contained SVG string for a board. Contains the grid and
 * nothing else — no title, no instruction, no page furniture — which is what
 * the print specification requires.
 */
export function boardMarkup(board: LevelBoard): string {
  const p = prepareBoard(board);
  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.width.toFixed(2)} ${p.height.toFixed(2)}"` +
      ' shape-rendering="geometricPrecision">',
  );
  // White page background so interference colours read correctly in print.
  parts.push(`<rect x="0" y="0" width="${p.width.toFixed(2)}" height="${p.height.toFixed(2)}" fill="#ffffff"/>`);

  for (const rc of p.cells) {
    parts.push(
      `<path d="${rc.framePath}" transform="translate(${rc.x.toFixed(2)} ${rc.y.toFixed(2)})" ` +
        `fill="none" stroke="${FRAME_STROKE}" stroke-width="${rc.frameStroke.toFixed(2)}"/>`,
    );
  }

  for (const rc of p.cells) {
    const c = rc.cell;
    if (c.step === 0) continue;
    if (c.label) {
      // Baseline is computed rather than relying on `dominant-baseline`, which
      // svg2pdf ignores. Helvetica's cap height is ~0.717em, so this centres the
      // glyph on the cell centre to within a fraction of a pixel.
      const baseline = rc.y + rc.fontSize * CAP_CENTER_OFFSET;
      parts.push(
        `<text x="${rc.x.toFixed(2)}" y="${baseline.toFixed(2)}" fill="${rc.ink}" ` +
          `font-family="Helvetica, Arial, sans-serif" font-size="${rc.fontSize.toFixed(2)}" ` +
          `text-anchor="middle">${esc(c.label)}</text>`,
      );
    }
  }

  parts.push('</svg>');
  return parts.join('');
}
