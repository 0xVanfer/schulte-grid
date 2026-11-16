import type { LevelBoard } from '../core/types';
import { formatDuration, useT } from '../i18n';
import { formatGrid } from '../config/variants';
import { StaticBoard } from './StaticBoard';

/**
 * The batch as a list of board thumbnails.
 *
 * Shown beside the board while playing, so "which board am I on" and "what
 * else is in this batch" are always answerable without leaving the page. Each
 * thumbnail jumps straight to that board.
 */
export function BoardList({
  boards,
  tierLabel,
  grid,
  selectedIndex,
  bestMs,
  onSelect,
}: {
  boards: LevelBoard[];
  /** Name of the tier, already translated. */
  tierLabel: string;
  grid: { rows: number; cols: number };
  selectedIndex: number;
  bestMs: number | null;
  onSelect: (index: number) => void;
}) {
  const { t } = useT();

  return (
    <section className="board-list">
      <h2 className="board-list__title">
        {t('preview.heading')} · {tierLabel} · {formatGrid(grid)}
      </h2>
      <div className="board-list__grid">
        {boards.map((board, index) => (
          <button
            key={board.id}
            type="button"
            className={`board-thumb${index === selectedIndex ? ' is-selected' : ''}`}
            onClick={() => onSelect(index)}
            aria-current={index === selectedIndex}
          >
            <StaticBoard board={board} />
            <span className="muted">{t('preview.board', { index: index + 1 })}</span>
          </button>
        ))}
      </div>
      {bestMs !== null ? (
        <p className="muted">
          {t('result.best')}: {formatDuration(bestMs)}
        </p>
      ) : null}
    </section>
  );
}
