import type { SymbolFill, SymbolShape } from '../core/types';

/**
 * Procedural symbol glyphs.
 *
 * Symbol boards draw vector paths rather than text. That is deliberate: the PDF
 * export maps text to the standard Helvetica font, whose repertoire is WinAnsi,
 * so exotic Unicode would silently disappear on paper. Paths also stay crisp at
 * any print resolution.
 *
 * All paths are centred on (0, 0) and sized by the caller.
 */

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(3);
}

function circlePath(r: number): string {
  return `M ${fmt(-r)} 0 A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(r)} 0 A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-r)} 0 Z`;
}

function regularPolygon(sides: number, r: number, rotationDeg: number): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = ((rotationDeg + (360 / sides) * i) * Math.PI) / 180;
    pts.push(`${fmt(r * Math.cos(a))} ${fmt(r * Math.sin(a))}`);
  }
  return `M ${pts.join(' L ')} Z`;
}

function starPath(points: number, rOuter: number, rInner: number, rotationDeg: number): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = ((rotationDeg + (360 / (points * 2)) * i) * Math.PI) / 180;
    pts.push(`${fmt(r * Math.cos(a))} ${fmt(r * Math.sin(a))}`);
  }
  return `M ${pts.join(' L ')} Z`;
}

function rectPath(r: number): string {
  return `M ${fmt(-r)} ${fmt(-r)} H ${fmt(r)} V ${fmt(r)} H ${fmt(-r)} Z`;
}

function diamondPath(r: number): string {
  return `M 0 ${fmt(-r)} L ${fmt(r)} 0 L 0 ${fmt(r)} L ${fmt(-r)} 0 Z`;
}

function plusPath(r: number): string {
  const a = r * 0.42;
  return [
    `M ${fmt(-a)} ${fmt(-r)}`,
    `H ${fmt(a)}`,
    `V ${fmt(-a)}`,
    `H ${fmt(r)}`,
    `V ${fmt(a)}`,
    `H ${fmt(a)}`,
    `V ${fmt(r)}`,
    `H ${fmt(-a)}`,
    `V ${fmt(a)}`,
    `H ${fmt(-r)}`,
    `V ${fmt(-a)}`,
    `H ${fmt(-a)}`,
    'Z',
  ].join(' ');
}

/** A diagonal cross (X), distinct from the upright `plus`. */
function crossPath(r: number): string {
  const a = r * 0.42;
  const b = r;
  return [
    `M ${fmt(-b)} ${fmt(-a)}`,
    `L ${fmt(-a)} ${fmt(-b)}`,
    `L ${fmt(a)} ${fmt(-b)}`,
    `L ${fmt(b)} ${fmt(-a)}`,
    `L ${fmt(a)} ${fmt(a)}`,
    `L ${fmt(a)} ${fmt(b)}`,
    `L ${fmt(-a)} ${fmt(b)}`,
    `L ${fmt(-b)} ${fmt(a)}`,
    `L ${fmt(-b)} ${fmt(-a)}`,
    'Z',
  ].join(' ');
}

/** Outline path for a shape, sized by `r` (the half-extent). */
export function shapePath(shape: SymbolShape, r: number): string {
  switch (shape) {
    case 'circle':
    case 'ring':
      return circlePath(r);
    case 'square':
      return rectPath(r);
    case 'diamond':
      return diamondPath(r);
    case 'triangle':
      return regularPolygon(3, r, -90);
    case 'triangleDown':
      return regularPolygon(3, r, 90);
    case 'pentagon':
      return regularPolygon(5, r, -90);
    case 'hexagon':
      return regularPolygon(6, r, -90);
    case 'heptagon':
      return regularPolygon(7, r, -90);
    case 'octagon':
      return regularPolygon(8, r, -90);
    case 'star5':
      return starPath(5, r, r * 0.46, -90);
    case 'star6':
      // Two overlapping triangles: an even-odd fill leaves the middle hexagon
      // open, which is what a six-pointed star should look like.
      return `${regularPolygon(3, r, -90)} ${regularPolygon(3, r, 90)}`;
    case 'cross':
      return crossPath(r);
    case 'plus':
      return plusPath(r);
  }
}

/**
 * Final path for a symbol, taking the fill treatment into account.
 *
 * `leftHalf` is implemented with an even-odd rule: the shape is drawn in full and
 * the right half of its bounding box is drawn over it, so the overlap cancels
 * out. That works for convex and non-convex shapes alike, which a real polygon
 * clip would not.
 */
export function symbolPath(shape: SymbolShape, r: number, fill: SymbolFill): string {
  const base = shapePath(shape, r);
  switch (fill) {
    case 'solid':
      return base;
    case 'outline':
      return base;
    case 'leftHalf':
      return `${base} M 0 ${fmt(-r * 1.6)} H ${fmt(r * 1.6)} V ${fmt(r * 1.6)} H 0 Z`;
  }
}

/** A `ring` is a circle with its centre removed; other shapes ignore this. */
export function ringHolePath(r: number): string {
  return circlePath(r * 0.55);
}
