import type { LevelBoard } from '../core/types';
import type { ResultEntry } from '../state/storage';
import { formatDuration, useT } from '../i18n';
import { getTier } from '../config/tiers';
import { formatGrid } from '../config/variants';

/** Shown when a board is finished, with the personal-best comparison. */

export function ResultCard({
  board,
  durationMs,
  mistakes,
  bestMs,
  isRecord,
  hasNext,
  onAgain,
  onNext,
  onExit,
}: {
  board: LevelBoard;
  durationMs: number;
  mistakes: number;
  bestMs: number | null;
  isRecord: boolean;
  hasNext: boolean;
  onAgain: () => void;
  onNext: () => void;
  onExit: () => void;
}) {
  const { t } = useT();
  const tier = getTier(board.tierId);
  const perTarget = durationMs / Math.max(1, board.sequenceLength);

  return (
    <div className="result">
      <h2 className="result__title">{t('result.heading')}</h2>

      <div className="result__grid">
        <div className="result__item">
          <span className="result__label">{t('result.time')}</span>
          <span className="result__value">{formatDuration(durationMs)}</span>
        </div>
        <div className="result__item">
          <span className="result__label">{t('result.mistakes')}</span>
          <span className="result__value">{mistakes}</span>
        </div>
        <div className="result__item">
          <span className="result__label">{t('result.pace')}</span>
          <span className="result__value">
            {(perTarget / 1000).toFixed(2)}s <span className="muted">{t('result.per_target')}</span>
          </span>
        </div>
        <div className="result__item">
          <span className="result__label">{t('result.best')}</span>
          <span className="result__value">
            {bestMs === null ? '—' : formatDuration(bestMs)}
          </span>
        </div>
      </div>

      <p className="result__meta muted">
        {t(`tier.${tier.id}`)} · {formatGrid(board.grid)} ·{' '}
        {board.sequenceLength} {t('history.target', { count: board.sequenceLength })}
      </p>

      {isRecord ? <p className="result__record">{t('result.record')}</p> : null}

      <div className="result__actions">
        <button type="button" className="btn" onClick={onAgain}>
          {t('result.again')}
        </button>
        {hasNext ? (
          <button type="button" className="btn btn--primary" onClick={onNext}>
            {t('result.next')}
          </button>
        ) : (
          <button type="button" className="btn btn--primary" onClick={onExit}>
            {t('play.exit')}
          </button>
        )}
      </div>
    </div>
  );
}

export function HistoryPanel({
  results,
  onClear,
}: {
  results: ResultEntry[];
  onClear: () => void;
}) {
  const { t } = useT();

  return (
    <section className="history">
      <header className="history__head">
        <h2>{t('history.heading')}</h2>
        {results.length > 0 ? (
          <button type="button" className="btn btn--ghost" onClick={onClear}>
            {t('history.clear')}
          </button>
        ) : null}
      </header>

      {results.length === 0 ? (
        <p className="muted">{t('history.empty')}</p>
      ) : (
        <ol className="history__list">
          {results.slice(0, 12).map((entry) => {
            const tier = (() => {
              try {
                return getTier(entry.tierId);
              } catch {
                return null;
              }
            })();
            return (
              <li key={entry.id} className="history__item">
                <span className="history__main">
                  {t('history.entry', {
                    tier: tier ? t(`tier.${tier.id}`) : entry.tierId,
                    grid: entry.grid.replace('x', ' × '),
                    time: formatDuration(entry.durationMs),
                  })}
                </span>
                <span className="history__meta muted">
                  {t('result.mistakes')}: {entry.mistakes}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
