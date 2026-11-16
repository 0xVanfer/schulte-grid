import { useEffect, useState } from 'react';
import type { LevelBoard, VariantSelection } from '../core/types';
import type { ResultEntry } from '../state/storage';
import { formatDuration, useT } from '../i18n';
import { getTier } from '../config/tiers';
import { formatGrid } from '../config/variants';

/**
 * The variations a result was played with, as translation keys.
 *
 * Only the ones that differ from the default are listed — the default says
 * nothing extra, while "heavy colour" or "honeycomb" is exactly the detail
 * someone wants when they look back at a result and ask "which one was that?".
 * The content type is always listed, because numbers and letters are different
 * exercises.
 */
function variationChips(variants: VariantSelection): string[] {
  const chips = [`variant.content_${variants.content}`];
  if (variants.color !== 'none') chips.push(`variant.color_${variants.color}`);
  if (variants.size !== 'none') chips.push(`variant.size_${variants.size}`);
  if (variants.layout !== 'rectangular') chips.push(`variant.layout_${variants.layout}`);
  if (variants.density === 'reduced') chips.push(`variant.density_${variants.density}`);
  if (variants.order !== 'forward') chips.push(`variant.order_${variants.order}`);
  return chips;
}

/** Shown when a board is finished, with the personal-best comparison. */

/** How long the delete confirmation waits before reverting on its own. */
const CONFIRM_TIMEOUT_MS = 8000;

export function ResultCard({
  board,
  durationMs,
  mistakes,
  bestMs,
  isRecord,
  hasNext,
  onNewBoard,
  onNext,
  onExit,
}: {
  board: LevelBoard;
  durationMs: number;
  mistakes: number;
  bestMs: number | null;
  isRecord: boolean;
  hasNext: boolean;
  onNewBoard: () => void;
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
            {t('result.pace_value', { value: (perTarget / 1000).toFixed(2) })}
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
      {!hasNext ? <p className="result__done muted">{t('result.done')}</p> : null}

      <div className="result__actions">
        <button type="button" className="btn" onClick={onNewBoard}>
          {t('result.new_board')}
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
  const [confirming, setConfirming] = useState(false);

  // The confirmation never sticks: leave it unattended and it falls back to
  // the plain button, so nobody comes back to a screen waiting on a decision.
  useEffect(() => {
    if (!confirming) return;
    const id = window.setTimeout(() => setConfirming(false), CONFIRM_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [confirming]);

  return (
    <section className="history">
      <header className="history__head">
        <h2>{t('history.heading')}</h2>
        {results.length > 0 ? (
          confirming ? (
            <div className="history__confirm">
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  onClear();
                  setConfirming(false);
                }}
              >
                {t('history.clear_confirm')}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirming(false)}>
                {t('history.clear_cancel')}
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn--ghost" onClick={() => setConfirming(true)}>
              {t('history.clear')}
            </button>
          )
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
            const chips = variationChips(entry.variants);
            return (
              <li key={entry.id} className="history__item">
                <div className="history__row">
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
                </div>
                {chips.length > 0 ? (
                  <div className="history__chips">
                    {chips.map((key) => (
                      <span key={key} className="history__chip">
                        {t(key)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
