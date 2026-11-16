import type { Cell, GridSpec, LayoutShape } from './types';

/**
 * Board geometry.
 *
 * Every layout returns cell centres and half-extents **normalised into a 0..1
 * box**. The renderer scales that box to whatever the destination is — a phone
 * screen, an A4 page, or a quarter of a folded A5 sheet — so one layout drives
 * all three without re-tuning.
 *
 * Layouts return a `frame` shape so the same code can draw a square cell, a
 * round one, or a honeycomb cell, and `layoutAspect` so the renderer scales
 * each layout to its own proportions instead of stretching it.
 */

export interface PlacedCell {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  frame: Cell['frame'];
}

const EPS = 1e-6;

/* ------------------------------------------------------------------ */
/* Rectangular (covers square and non-square)                           */
/* ------------------------------------------------------------------ */

function rectangular(grid: GridSpec): PlacedCell[] {
  const { rows, cols } = grid;
  const w = 1 / cols;
  const h = 1 / rows;
  const out: PlacedCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({
        cx: (c + 0.5) * w,
        cy: (r + 0.5) * h,
        rx: w / 2,
        ry: h / 2,
        frame: 'square',
      });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Circular                                                            */
/* ------------------------------------------------------------------ */

/**
 * Concentric rings. The number of rings and the split of cells across them are
 * derived from the grid the tier picked, so a 5×5 board and an 8×8 board get
 * visibly different ring structures rather than a cramped single ring.
 */
function circular(grid: GridSpec): PlacedCell[] {
  const n = grid.rows * grid.cols;

  // Ring count grows slowly with cell count.
  const ringCount = Math.max(1, Math.min(3, Math.round(Math.sqrt(n) / 2.7)));
  const weightSum = ((ringCount * (ringCount + 1)) / 2);

  const counts: number[] = [];
  let assigned = 0;
  for (let i = 0; i < ringCount; i++) {
    const share = i === ringCount - 1
      ? n - assigned
      : Math.max(3, Math.round((n * (i + 1)) / weightSum));
    counts.push(share);
    assigned += share;
  }

  // Candidate cell diameter: never larger than a cell of the equivalent square
  // grid, and never wider than the chord spacing the rings can actually provide.
  let d = (1 / Math.max(grid.rows, grid.cols)) * 0.92;
  const radiiFor = (dia: number) => {
    const rMax = 0.5 - dia / 2;
    return counts.map((_, i) => rMax * ((i + 1) / ringCount));
  };
  for (let i = 0; i < ringCount; i++) {
    const r = radiiFor(d)[i] as number;
    const count = counts[i] as number;
    if (count >= 2 && r > EPS) {
      const chord = 2 * r * Math.sin(Math.PI / count);
      if (chord < d * 1.12) d = chord / 1.12;
    }
  }

  const radii = radiiFor(d);
  const out: PlacedCell[] = [];
  for (let i = 0; i < ringCount; i++) {
    const count = counts[i] as number;
    const radius = radii[i] as number;
    // Offset every other ring by half a step so rings do not line up radially.
    const phase = (Math.PI * i) / ringCount;
    for (let j = 0; j < count; j++) {
      const a = phase + (2 * Math.PI * j) / count;
      out.push({
        cx: 0.5 + radius * Math.cos(a),
        cy: 0.5 + radius * Math.sin(a),
        rx: d / 2,
        ry: d / 2,
        frame: 'circle',
      });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Hexagonal                                                           */
/* ------------------------------------------------------------------ */

/**
 * Pointy-top honeycomb.
 *
 * The hexagons are **regular** and **share their edges exactly** — there is no
 * gap between neighbours, so a honeycomb board reads as one continuous sheet
 * rather than a field of separate cells.
 *
 * Geometry (in hexagon half-widths):
 *   - a regular pointy-top hexagon is 1 wide and 2/√3 tall (half-extents);
 *   - neighbours in a row sit one full width apart;
 *   - the next row is offset half a width and dropped by 3/4 of a height,
 *     which is exactly where a regular hexagon's lower edge meets its
 *     neighbour's upper edge.
 */
const HEX_HALF_W = 1;
const HEX_HALF_H = 2 / Math.sqrt(3);

/** Total width of a honeycomb board, in hexagon half-widths. */
function hexWidth(grid: GridSpec): number {
  return grid.cols * 2 * HEX_HALF_W + HEX_HALF_W;
}

/** Total height of a honeycomb board, in hexagon half-heights. */
function hexHeight(grid: GridSpec): number {
  const pitchY = 1.5 * HEX_HALF_H;
  return pitchY * (grid.rows - 1) + 2 * HEX_HALF_H;
}

function hexagonal(grid: GridSpec): PlacedCell[] {
  const { rows, cols } = grid;
  const pitchX = 2 * HEX_HALF_W;
  const pitchY = 1.5 * HEX_HALF_H;
  const width = hexWidth(grid);
  const height = hexHeight(grid);

  const out: PlacedCell[] = [];
  for (let r = 0; r < rows; r++) {
    // Odd rows are shifted half a cell sideways, so the board spans half a cell
    // more than `cols` — sizing by `cols` alone would push those cells off.
    const shift = r % 2 === 0 ? 0 : HEX_HALF_W;
    for (let c = 0; c < cols; c++) {
      out.push({
        cx: (c * pitchX + shift + HEX_HALF_W) / width,
        cy: (r * pitchY + HEX_HALF_H) / height,
        rx: HEX_HALF_W / width,
        ry: HEX_HALF_H / height,
        frame: 'hexagon',
      });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function placeCells(shape: LayoutShape, grid: GridSpec): PlacedCell[] {
  switch (shape) {
    case 'rectangular':
      return rectangular(grid);
    case 'circular':
      return circular(grid);
    case 'hexagonal':
      return hexagonal(grid);
  }
}

/**
 * Width / height of the board for a layout.
 *
 * The renderer scales the normalised 0..1 box to this aspect, so a layout that
 * is not square has to declare it — otherwise the cells would be stretched.
 * A honeycomb is wider than it is tall, because the rows overlap horizontally.
 */
export function layoutAspect(shape: LayoutShape, grid: GridSpec): number {
  switch (shape) {
    case 'rectangular':
      return grid.cols / grid.rows;
    case 'circular':
      return 1;
    case 'hexagonal':
      return hexWidth(grid) / hexHeight(grid);
  }
}

/**
 * SVG path for a cell frame, in the normalised space where the cell's bounding
 * box is centred on (0, 0) with half-extents (rx, ry).
 */
export function framePath(frame: Cell['frame'], rx: number, ry: number): string {
  const x = rx;
  const y = ry;
  switch (frame) {
    case 'square':
      return `M ${-x} ${-y} H ${x} V ${y} H ${-x} Z`;
    case 'circle': {
      // rx/ry are equal for round layouts, but keep it general.
      const r = Math.min(rx, ry);
      return `M ${-r} 0 A ${r} ${r} 0 1 0 ${r} 0 A ${r} ${r} 0 1 0 ${-r} 0 Z`;
    }
    case 'hexagon': {
      // Pointy-top hexagon inscribed in the bounding box.
      const pts: Array<[number, number]> = [
        [0, -y],
        [x, -y / 2],
        [x, y / 2],
        [0, y],
        [-x, y / 2],
        [-x, -y / 2],
      ];
      return `M ${pts.map(([px, py]) => `${px} ${py}`).join(' L ')} Z`;
    }
  }
}
