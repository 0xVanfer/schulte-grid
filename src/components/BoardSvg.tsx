import { useCallback, useMemo, useRef, useState } from 'react';
import type { LevelBoard } from '../core/types';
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
 * There is no "show the target" overlay: the board never points at the next
 * cell. A wrong cell is drawn in red and stays that way until the right number
 * is found.
 *
 * Accessibility: the grid is a single tab stop with arrow-key movement between
 * cells (spatial, so it works for honeycomb and circular layouts too) and
 * Enter/Space to select.
 */

export interface BoardSvgProps {
  board: LevelBoard;
  /** Cell ids already found. */
  found: ReadonlySet<number>;
  /** Cell id of the most recent wrong tap; -1 when none. */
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

export function BoardSvg(props: BoardSvgProps) {
  const { board, found, wrongCellId, onSelect, gridLabel } = props;
  const { t } = useT();
  const prepared = useMemo(() => prepareBoard(board), [board]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursor, setCursor] = useState(() => firstFocusable(board));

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

  const showError = wrongCellId >= 0;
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

      {/* Values. Found cells fade rather than disappear, so the board's shape
          stays readable and the child keeps spatial context. */}
      {prepared.cells.map((rc) => {
        if (rc.cell.step === 0) return null;
        const dim = found.has(rc.cell.id) ? 0.2 : 1;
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
            {/* Follow the cell's own shape. A bounding rectangle would steal
                clicks from neighbours on a honeycomb board, where consecutive
                rows interlock. */}
            <path
              d={rc.framePath}
              transform={`translate(${rc.x} ${rc.y})`}
              fill="transparent"
              pointerEvents="all"
            />
          </g>
        );
      })}
    </svg>
  );
}
