import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LevelBoard } from '../core/types';
import { formatDuration, useT } from '../i18n';
import { BoardSvg } from './BoardSvg';
import { ValueChip } from './ValueChip';

/**
 * On-screen challenge mode (spec §3.3).
 *
 * The clock starts on the first selection, not on mount, so reading the board
 * does not cost time. Timing uses `performance.now()` via a wall-clock start
 * stamp, and the display timer runs on an interval only while playing.
 *
 * There are no hints. Marking the next target would do the child's work for
 * them, and the whole point of the exercise is that they search for it. The
 * only feedback is about mistakes: a wrong cell stays marked in red until the
 * right number is picked, and the player simply tries again.
 */

export interface ChallengeResult {
  durationMs: number;
  mistakes: number;
}

export function ChallengeView({
  board,
  gridLabel,
  onComplete,
  onRestart,
  onExit,
}: {
  board: LevelBoard;
  gridLabel: string;
  onComplete: (result: ChallengeResult) => void;
  onRestart: () => void;
  onExit: () => void;
}) {
  const { t } = useT();
  const [found, setFound] = useState<ReadonlySet<number>>(() => new Set());
  const [wrongCellId, setWrongCellId] = useState(-1);
  const [mistakes, setMistakes] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [nextStep, setNextStep] = useState(1);

  const startRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  /** Authoritative mistake count: state updates are not visible until render. */
  const mistakesRef = useRef(0);

  /** The cell the player must find next, for the readout and the wrong message. */
  const nextCell = useMemo(
    () => board.cells.find((c) => c.step === nextStep) ?? null,
    [board, nextStep],
  );
  const wrongCell = useMemo(
    () => (wrongCellId < 0 ? null : (board.cells[wrongCellId] ?? null)),
    [board, wrongCellId],
  );

  // Live timer.
  useEffect(() => {
    if (startedAt === null) return;
    const id = window.setInterval(() => {
      setElapsed(performance.now() - (startRef.current ?? startedAt));
    }, 100);
    return () => window.clearInterval(id);
  }, [startedAt]);

  const reset = useCallback(() => {
    setFound(new Set());
    setWrongCellId(-1);
    setMistakes(0);
    mistakesRef.current = 0;
    setStartedAt(null);
    setElapsed(0);
    setNextStep(1);
    startRef.current = null;
    completedRef.current = false;
  }, []);

  useEffect(() => {
    reset();
  }, [board.id, reset]);

  const handleSelect = useCallback(
    (cellId: number) => {
      if (completedRef.current) return;
      const cell = board.cells[cellId];
      if (!cell || cell.step === 0) return;

      const now = performance.now();
      if (startRef.current === null) {
        startRef.current = now;
        setStartedAt(now);
      }

      if (cell.step !== nextStep) {
        // Wrong cell: count it and leave it marked in red. Nothing pauses —
        // the player just looks again and taps the number they actually want.
        mistakesRef.current += 1;
        setMistakes(mistakesRef.current);
        setWrongCellId(cellId);
        return;
      }

      setWrongCellId(-1);
      setFound((prev) => new Set(prev).add(cellId));

      const following = nextStep + 1;
      if (following > board.sequenceLength) {
        completedRef.current = true;
        const finishedAt = performance.now();
        onComplete({
          durationMs: Math.max(0, finishedAt - (startRef.current ?? finishedAt)),
          mistakes: mistakesRef.current,
        });
        return;
      }
      setNextStep(following);
    },
    [board, nextStep, onComplete],
  );

  /** Value shown in the "that was X" message after a wrong tap. */
  const progress = found.size;
  const total = board.sequenceLength;

  return (
    <div className="challenge">
      <h2 className="challenge__heading">{t('play.heading')}</h2>

      <div className="challenge__bar">
        <div className="stat">
          <span className="stat__label">{t('play.time')}</span>
          <span className="stat__value">{formatDuration(elapsed)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">{t('play.progress')}</span>
          <span className="stat__value">
            {progress} {t('common.of')} {total}
          </span>
        </div>
        <div className="stat">
          <span className="stat__label">{t('play.mistakes')}</span>
          <span className="stat__value">{mistakes}</span>
        </div>
        <div className="stat stat--target">
          <span className="stat__label">{t('play.next')}</span>
          <span className="stat__value stat__value--target">
            {/* Never in the target cell's interference colour — that would hand
                the child the cell on a plate. */}
            {nextCell ? <ValueChip label={nextCell.label} size={30} /> : null}
          </span>
        </div>
      </div>

      <div className="challenge__stage">
        <BoardSvg
          board={board}
          found={found}
          wrongCellId={wrongCellId}
          onSelect={handleSelect}
          gridLabel={gridLabel}
        />
      </div>

      <div className="challenge__status">
        {startedAt === null ? (
          <p className="muted">{t('play.start_hint')}</p>
        ) : wrongCell && wrongCell.step > 0 ? (
          <p className="challenge__wrong">
            {t('play.wrong_before')}
            <ValueChip label={wrongCell.label} size={20} />
            {t('play.wrong_after')}
          </p>
        ) : null}
        <p className="muted">{t('play.keyboard_help')}</p>
      </div>

      <div className="challenge__actions">
        <button type="button" className="btn" onClick={onRestart}>
          {t('play.restart')}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onExit}>
          {t('play.exit')}
        </button>
      </div>
    </div>
  );
}
