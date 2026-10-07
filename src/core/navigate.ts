import type { LevelBoard } from './types';

/**
 * Keyboard navigation for the board.
 *
 * Arrow keys move between cells by geometry rather than by grid index, so the
 * same implementation works for a plain square grid, a honeycomb and a scattered
 * layout alike (spec §7, accessibility).
 *
 * Scoring: among the cells in the requested half-plane, prefer the one that is
 * closest along the movement axis, with a penalty for lateral drift. Without the
 * penalty, pressing "right" on a staggered row would jump diagonally.
 */

type Dir = 'left' | 'right' | 'up' | 'down';

const DELTA: Record<Dir, { dx: number; dy: number }> = {
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
};

/** How strongly lateral drift is penalised, relative to along-axis distance. */
const DRIFT_PENALTY = 1.8;

export function cellInDirection(
  board: LevelBoard,
  fromId: number,
  dir: Dir,
): number | null {
  const { dx, dy } = DELTA[dir];
  const origin = board.cells[fromId];
  if (!origin) return null;

  let bestId: number | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const cell of board.cells) {
    if (cell.id === fromId) continue;
    const vx = cell.cx - origin.cx;
    const vy = cell.cy - origin.cy;

    const along = vx * dx + vy * dy;
    // Must be strictly in front of us on the movement axis.
    if (along <= 1e-9) continue;

    const drift = Math.abs(vx * dy - vy * dx);
    const score = along + drift * DRIFT_PENALTY;
    if (score < bestScore) {
      bestScore = score;
      bestId = cell.id;
    }
  }
  return bestId;
}

/** Reasonable starting focus for a board: the cell nearest the top-left. */
export function firstFocusable(board: LevelBoard): number {
  let bestId = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const cell of board.cells) {
    const score = cell.cx + cell.cy;
    if (score < bestScore) {
      bestScore = score;
      bestId = cell.id;
    }
  }
  return bestId;
}
