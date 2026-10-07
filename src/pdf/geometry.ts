import { LEVELS_PER_PAGE, type Orientation } from '../config/variants';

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

/** Outer margin on a portrait page — about 15 mm, clear of any printer. */
export const PORTRAIT_MARGIN = 42;

/** Inset inside each landscape quadrant, giving the 2 × 2 block even gutters. */
export const QUADRANT_INSET = 14;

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
 * Portrait: one board, centred in the printable area.
 *
 * Landscape: the page is a 2 × 2 block of quadrants. That layout is chosen so
 * that folding the sheet once down the vertical centre line yields two A5
 * portrait halves, each carrying the two boards from one column — centred
 * horizontally, and centred as a pair vertically.
 */
export function placementFor(
  orientation: Orientation,
  aspect: number,
  slot: number,
): Placement {
  const page = pageGeometry(orientation);

  if (orientation === 'portrait') {
    const box = fitIntoSlot(
      PORTRAIT_MARGIN,
      PORTRAIT_MARGIN,
      page.width - 2 * PORTRAIT_MARGIN,
      page.height - 2 * PORTRAIT_MARGIN,
      aspect,
    );
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  }

  const col = slot % 2;
  const row = Math.floor(slot / 2);
  const qw = page.width / 2;
  const qh = page.height / 2;
  const box = fitIntoSlot(
    col * qw + QUADRANT_INSET,
    row * qh + QUADRANT_INSET,
    qw - 2 * QUADRANT_INSET,
    qh - 2 * QUADRANT_INSET,
    aspect,
  );
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}

/** Every placement for a batch, in reading order. */
export function placements(
  count: number,
  orientation: Orientation,
  aspect: number,
): Placement[] {
  const perPage = LEVELS_PER_PAGE[orientation];
  return Array.from({ length: count }, (_, i) =>
    placementFor(orientation, aspect, i % perPage),
  );
}

export function pageCount(count: number, orientation: Orientation): number {
  return Math.max(1, Math.ceil(count / LEVELS_PER_PAGE[orientation]));
}
