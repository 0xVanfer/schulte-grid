import type { Cell, GridSpec, LayoutShape } from './types';
import type { Rng } from './rng';

/**
 * Board geometry.
 *
 * Every layout returns cell centres and half-extents **normalised into a 0..1
 * box**. The renderer scales that box to whatever the destination is — a phone
 * screen, an A4 page, or a quarter of a folded A5 sheet — so one layout drives
 * all three without re-tuning.
 *
 * Layouts return a `frame` shape so the same code can draw a square cell, a
 * round one, or a honeycomb cell.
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

/** Odd-r offset honeycomb: every other row is nudged half a cell sideways. */
function hexagonal(grid: GridSpec): PlacedCell[] {
  const { rows, cols } = grid;
  // Odd rows are shifted half a cell, so the board spans `cols + 0.5` cells
  // horizontally — sizing by `cols` alone would push those cells off the edge.
  const widthUnits = cols + 0.5;
  const cw = 1 / widthUnits;
  const ch = 1 / rows;

  const out: PlacedCell[] = [];
  for (let r = 0; r < rows; r++) {
    const shift = r % 2 === 0 ? 0 : 0.5;
    for (let c = 0; c < cols; c++) {
      out.push({
        cx: (c + 0.5 + shift) * cw,
        cy: (r + 0.5) * ch,
        rx: (cw * 0.94) / 2,
        ry: (ch * 0.86) / 2,
        frame: 'hexagon',
      });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Scattered                                                           */
/* ------------------------------------------------------------------ */

/**
 * Jittered, non-overlapping positions. Rejection sampling with a relaxation pass
 * so a tight board still resolves instead of failing to place cells.
 */
function scattered(grid: GridSpec, rng: Rng): PlacedCell[] {
  const n = grid.rows * grid.cols;
  const aspect = Math.max(grid.cols / grid.rows, 1 / (grid.cols / grid.rows), 1);
  const d = Math.min(0.98 / Math.sqrt(n * aspect), 1 / Math.max(grid.rows, grid.cols) * 1.35);
  const r = d / 2;

  // Margin keeps cells off the very edge of the normalised box.
  const lo = r + 0.015;
  const hi = 1 - r - 0.015;
  if (hi <= lo) {
    // Degenerate for very large boards — fall back to a regular lattice.
    return rectangular(grid).map((p) => ({ ...p, frame: 'circle' as const }));
  }

  // Minimum centre-to-centre distance, squared. Declared `let` because each
  // relaxation pass loosens it slightly.
  let spacingSq = d * 1.16 * d * 1.16;
  const points: PlacedCell[] = [];

  for (let relax = 0; relax < 5 && points.length < n; relax++) {
    const attempts = relax === 0 ? n * 30 : n * 60;
    for (let a = 0; a < attempts && points.length < n; a++) {
      const cx = rng.range(lo, hi);
      const cy = rng.range(lo, hi);
      let ok = true;
      for (const p of points) {
        const dx = p.cx - cx;
        const dy = p.cy - cy;
        if (dx * dx + dy * dy < spacingSq) {
          ok = false;
          break;
        }
      }
      if (ok) points.push({ cx, cy, rx: r, ry: r, frame: 'circle' });
    }
    // Relax the spacing a little each pass; a slightly tight board still works.
    if (relax < 4) spacingSq *= 0.88;
  }

  // If relaxation still could not place everything, top up on a loose lattice so
  // the board always has the full cell count.
  if (points.length < n) {
    const fallback = rectangular(grid);
    for (const p of fallback) {
      if (points.length >= n) break;
      points.push({ ...p, frame: 'circle' });
    }
  }
  return points;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function placeCells(shape: LayoutShape, grid: GridSpec, rng: Rng): PlacedCell[] {
  switch (shape) {
    case 'rectangular':
      return rectangular(grid);
    case 'circular':
      return circular(grid);
    case 'hexagonal':
      return hexagonal(grid);
    case 'scattered':
      return scattered(grid, rng);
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
