import { useCallback, useMemo, useRef, useState } from 'react';
import type { FeedbackMode, HintMode, LevelBoard } from '../core/types';
import { CAP_CENTER_OFFSET, prepareBoard } from '../render/board';
import { FRAME_STROKE } from '../config/tokens';
import { cellInDirection, firstFocusable } from '../core/navigate';
import { useT } from '../i18n';

/**
 * The interactive board.
 *
 * Consumes exactly the same `prepareBoard` model as the print renderer, so what
 * a child solves on screen is what comes out of the printer.
 *
 * Accessibility: the grid is a single tab stop with arrow-key movement between
 * cells (spatial, so it works for honeycomb and scattered layouts too) and
 * Enter/Space to select.
 */

export interface BoardSvgProps {
  board: LevelBoard;
  /** Cell ids already found. */
  found: ReadonlySet<number>;
  /** The ordinal the player must find next, or 0 once the board is solved. */
  nextStep: number;
  hint: HintMode;
  feedback: FeedbackMode;
  /** Cell id of a recent wrong tap, for the error flash; -1 when none. */
  wrongCellId: number;
  onSelect: (cellId: number) => void;
  /** Grid key like "5x5", used in the accessible name. */
  gridLabel: string;
}

type Dir = 'left' | 'right' | 'up' | 'down';

const KEY_DIR: Record<string, Dir> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/** How far the hint outline sits outside the cell frame, as a fraction. */
const HINT_INSET = 1.22;

export function BoardSvg(props: BoardSvgProps) {
  const { board, found, nextStep, hint, feedback, wrongCellId, onSelect, gridLabel } = props;
  const { t } = useT();
  const prepared = useMemo(() => prepareBoard(board), [board]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursor, setCursor] = useState(() => firstFocusable(board));

  /** The single cell the "show target" hint points at. */
  const hintCellId = useMemo(() => {
    if (hint === 'off' || nextStep <= 0) return -1;
    return board.cells.find((c) => c.step === nextStep)?.id ?? -1;
  }, [hint, nextStep, board]);

  const moveFocus = useCallback((cellId: number) => {
    setCursor(cellId);
    const node = svgRef.current?.querySelector<SVGGElement>(`[data-cell="${cellId}"]`);
    node?.focus();
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<SVGGElement>) => {
      const from = Number(e.currentTarget.dataset.cell ?? '0');
      const dir = KEY_DIR[e.key];
      if (dir) {
        const to = cellInDirection(board, from, dir);
        if (to !== null) {
          e.preventDefault();
          moveFocus(to);
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!found.has(from)) onSelect(from);
      }
    },
    [board, found, moveFocus, onSelect],
  );

  // Reset the keyboard cursor whenever the board changes underneath us.
  const cursorBoardId = board.id;
  const [cursorForBoard, setCursorForBoard] = useState(cursorBoardId);
  if (cursorForBoard !== cursorBoardId) {
    setCursorForBoard(cursorBoardId);
    setCursor(firstFocusable(board));
  }

  const showError = feedback !== 'off' && wrongCellId >= 0;
  const showTarget = hint === 'explicit' && hintCellId >= 0;
  const ringStroke = '#1a73e8';

  return (
    <svg
      ref={svgRef}
      className="board-svg"
      viewBox={`0 0 ${prepared.width} ${prepared.height}`}
      role="grid"
      aria-label={t('a11y.grid_label', { grid: gridLabel })}
      preserveAspectRatio="xMidYMid meet"
    >
      <rect x="0" y="0" width={prepared.width} height={prepared.height} fill="transparent" />

      {/* Frames first, so a glyph always sits above every neighbour's border. */}
      {prepared.cells.map((rc) => {
        const isWrong = showError && wrongCellId === rc.cell.id;
        return (
          <path
            key={`frame-${rc.cell.id}`}
            d={rc.framePath}
            transform={`translate(${rc.x} ${rc.y})`}
            fill="none"
            stroke={isWrong ? '#d32f2f' : FRAME_STROKE}
            strokeWidth={isWrong ? rc.frameStroke * 2.4 : rc.frameStroke}
          />
        );
      })}

      {/* Glyphs. Found cells fade rather than disappear, so the board's shape
          stays readable and the child keeps spatial context. */}
      {prepared.cells.map((rc) => {
        if (rc.cell.step === 0) return null;
        const dim = found.has(rc.cell.id) ? 0.2 : 1;
        if (rc.glyph) {
          const g = rc.glyph;
          return (
            <path
              key={`glyph-${rc.cell.id}`}
              d={g.hole ? `${g.path} ${g.hole}` : g.path}
              transform={`translate(${rc.x} ${rc.y})${g.rotation ? ` rotate(${g.rotation})` : ''}`}
              fill={g.outline ? 'none' : rc.ink}
              stroke={g.outline ? rc.ink : 'none'}
              strokeWidth={g.strokeWidth}
              fillRule={g.evenOdd ? 'evenodd' : 'nonzero'}
              opacity={dim}
              pointerEvents="none"
            />
          );
        }
        return rc.cell.label ? (
          <text
            key={`text-${rc.cell.id}`}
            x={rc.x}
            y={rc.y + rc.fontSize * CAP_CENTER_OFFSET}
            fill={rc.ink}
            fontFamily="Helvetica, Arial, sans-serif"
            fontSize={rc.fontSize}
            textAnchor="middle"
            opacity={dim}
            pointerEvents="none"
          >
            {rc.cell.label}
          </text>
        ) : null;
      })}

      {/* Hint outline, above glyphs so a neighbouring cell can never cover it.
          Sized from the cell's own box rather than a fixed radius, so it hugs a
          square cell, a round cell and a hexagon equally well. */}
      {showTarget
        ? prepared.cells
            .filter((rc) => rc.cell.id === hintCellId)
            .map((rc) => (
              <rect
                key="hint"
                x={rc.x - rc.rx * HINT_INSET}
                y={rc.y - rc.ry * HINT_INSET}
                width={rc.rx * 2 * HINT_INSET}
                height={rc.ry * 2 * HINT_INSET}
                rx={Math.min(rc.rx, rc.ry) * 0.35}
                fill="none"
                stroke={ringStroke}
                strokeWidth={rc.frameStroke * 2}
                strokeDasharray={`${rc.frameStroke * 5} ${rc.frameStroke * 4}`}
                pointerEvents="none"
              />
            ))
        : null}

      {/* Focus ring for keyboard users. */}
      {prepared.cells
        .filter((rc) => rc.cell.id === cursor)
        .map((rc) => (
          <rect
            key="focus"
            x={rc.x - rc.rx * 1.12}
            y={rc.y - rc.ry * 1.12}
            width={rc.rx * 2.24}
            height={rc.ry * 2.24}
            rx={Math.min(rc.rx, rc.ry) * 0.5}
            fill="none"
            stroke={ringStroke}
            strokeWidth={rc.frameStroke * 1.6}
            pointerEvents="none"
          />
        ))}

      {/* Hit areas + focus. Roving tabindex keeps the board a single tab stop. */}
      {prepared.cells.map((rc, i) => {
        const isFound = found.has(rc.cell.id);
        const value = rc.cell.label ?? '';
        const label =
          rc.cell.step === 0
            ? t('a11y.cell_blank', { position: i + 1, total: prepared.cells.length })
            : isFound
              ? t('a11y.cell_found', { value })
              : t('a11y.cell', { value, position: i + 1, total: prepared.cells.length });

        return (
          <g
            key={`hit-${rc.cell.id}`}
            data-cell={rc.cell.id}
            role="gridcell"
            tabIndex={rc.cell.id === cursor ? 0 : -1}
            aria-label={label}
            aria-disabled={isFound || undefined}
            className="board-cell"
            onKeyDown={handleKeyDown}
            onFocus={() => setCursor(rc.cell.id)}
            onClick={() => {
              if (isFound) return;
              onSelect(rc.cell.id);
            }}
          >
            <rect
              x={rc.x - rc.rx}
              y={rc.y - rc.ry}
              width={rc.rx * 2}
              height={rc.ry * 2}
              fill="transparent"
              pointerEvents="all"
            />
          </g>
        );
      })}
    </svg>
  );
}
