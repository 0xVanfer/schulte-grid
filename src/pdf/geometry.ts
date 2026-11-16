import type { Orientation } from '../config/variants';

export type { Orientation };

/**
 * Page geometry for print output.
 *
 * Kept free of jsPDF and the DOM so it can be unit-tested on its own, and so the
 * on-screen preview and the PDF exporter are provably driven by the same maths.
 *
 * A4 in PostScript points: 210 × 297 mm.
 */

export const A4_SHORT = 595.276;
export const A4_LONG = 841.89;

/** Outer margin on a page — about 15 mm, clear of any printer. */
export const PORTRAIT_MARGIN = 42;

/** Inset around each board on a sheet that holds several of them. */
export const SLOT_INSET = 14;

/**
 * How many grids share one sheet.
 *
 * This is the user's choice, independent of the page orientation: the same
 * count fits both a portrait and a landscape sheet, and the boards come out the
 * same size either way. The orientation only says which way the paper goes
 * into the printer.
 */
export type BoardsPerPage = 1 | 2 | 4;

/** The counts a parent can pick, smallest first. */
export const BOARDS_PER_PAGE_OPTIONS: readonly BoardsPerPage[] = [1, 2, 4];

/**
 * Margin kept around each board's slot.
 *
 * One board alone on a page gets the full printer margin. Four on a sheet are
 * meant to be folded once into two A5 halves, so they use a tighter inset to
 * stay as large as possible in each half.
 */
function slotInset(perPage: BoardsPerPage): number {
  return perPage === 4 ? SLOT_INSET : PORTRAIT_MARGIN;
}

export interface PageGeometry {
  width: number;
  height: number;
}

export interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function pageGeometry(orientation: Orientation): PageGeometry {
  return orientation === 'landscape'
    ? { width: A4_LONG, height: A4_SHORT }
    : { width: A4_SHORT, height: A4_LONG };
}

/**
 * The grid a sheet is divided into.
 *
 * Two boards split the sheet along its **longer** axis — side by side on a
 * landscape sheet, stacked on a portrait one — so two boards are the same size
 * whichever way the paper goes in. Four are always a 2 × 2 block.
 */
export function pageArrangement(
  orientation: Orientation,
  perPage: BoardsPerPage,
): { cols: number; rows: number } {
  if (perPage === 1) return { cols: 1, rows: 1 };
  if (perPage === 4) return { cols: 2, rows: 2 };
  const page = pageGeometry(orientation);
  return page.width >= page.height ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
}

/** Fit a board of the given aspect into a slot, preserving aspect and centring. */
export function fitIntoSlot(
  slotX: number,
  slotY: number,
  slotW: number,
  slotH: number,
  aspect: number,
): Placement {
  let w = slotW;
  let h = w / aspect;
  if (h > slotH) {
    h = slotH;
    w = h * aspect;
  }
  return {
    x: slotX + (slotW - w) / 2,
    y: slotY + (slotH - h) / 2,
    width: w,
    height: h,
  };
}

/**
 * Where a single board sits on a page, for a board of the given aspect.
 *
 * The sheet is divided into equal cells; each board is inset from its own cell
 * and then centred inside what is left. Because the inset is symmetric, a
 * board's centre is always its cell's centre — which is what keeps the
 * fold-once-into-two-A5-halves property true for every count.
 *
 * `slot` is the board's index on the page, in reading order.
 */
export function placementFor(
  orientation: Orientation,
  aspect: number,
  slot: number,
  perPage: BoardsPerPage,
): Placement {
  const page = pageGeometry(orientation);
  const { cols, rows } = pageArrangement(orientation, perPage);
  const cellW = page.width / cols;
  const cellH = page.height / rows;
  const col = slot % cols;
  const row = Math.floor(slot / cols);
  const inset = slotInset(perPage);

  return fitIntoSlot(
    col * cellW + inset,
    row * cellH + inset,
    cellW - 2 * inset,
    cellH - 2 * inset,
    aspect,
  );
}

/** Every placement for a batch, in reading order. */
export function placements(
  count: number,
  orientation: Orientation,
  aspect: number,
  perPage: BoardsPerPage,
): Placement[] {
  return Array.from({ length: count }, (_, i) =>
    placementFor(orientation, aspect, i % perPage, perPage),
  );
}

export function pageCount(count: number, perPage: BoardsPerPage): number {
  return Math.max(1, Math.ceil(count / perPage));
}
