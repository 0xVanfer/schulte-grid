import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeedbackMode, HintMode, LevelBoard } from '../core/types';
import { formatDuration, useT } from '../i18n';
import { BoardSvg } from './BoardSvg';
import { GlyphChip } from './GlyphChip';
import { cellInk } from '../core/generate';

/**
 * On-screen challenge mode (spec §3.3).
 *
 * The clock starts on the first selection, not on mount, so reading the board
 * does not cost time. Timing uses `performance.now()` via a wall-clock start
 * stamp, and the display timer runs on an interval only while playing.
 */

export interface ChallengeResult {
  durationMs: number;
  mistakes: number;
}

/**
 * How long a wrong tap stays flagged. Long enough for a young child to notice
 * which cell was wrong and look again, short enough not to feel sticky.
 */
const WRONG_FLASH_MS = 1800;
/** "Subtle" hints appear after this long without a correct tap. */
const SUBTLE_HINT_AFTER_MS = 2600;

export function ChallengeView({
  board,
  hint,
  feedback,
  gridLabel,
  onComplete,
  onRestart,
  onExit,
}: {
  board: LevelBoard;
  hint: HintMode;
  feedback: FeedbackMode;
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
  const [paused, setPaused] = useState(false);
  const [attemptCount, setAttemptCount] = useState(0);
  const [nextStep, setNextStep] = useState(1);
  const [showNudge, setShowNudge] = useState(false);

  const startRef = useRef<number | null>(null);
  const wrongTimer = useRef<number | null>(null);
  const completedRef = useRef(false);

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
    if (startedAt === null || paused) return;
    const id = window.setInterval(() => {
      setElapsed(performance.now() - (startRef.current ?? startedAt));
    }, 100);
    return () => window.clearInterval(id);
  }, [startedAt, paused]);

  // "Subtle" hint: after a spell of inactivity, point at the next target.
  useEffect(() => {
    if (hint !== 'subtle' || startedAt === null || paused) {
      setShowNudge(false);
      return;
    }
    setShowNudge(false);
    const id = window.setTimeout(() => setShowNudge(true), SUBTLE_HINT_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [hint, attemptCount, startedAt, paused]);

  // Clear any pending flash when the board changes.
  useEffect(() => {
    return () => {
      if (wrongTimer.current !== null) window.clearTimeout(wrongTimer.current);
    };
  }, [board.id]);

  const reset = useCallback(() => {
    setFound(new Set());
    setWrongCellId(-1);
    setMistakes(0);
    setStartedAt(null);
    setElapsed(0);
    setPaused(false);
    setAttemptCount(0);
    setNextStep(1);
    setShowNudge(false);
    startRef.current = null;
    completedRef.current = false;
  }, []);

  useEffect(() => {
    reset();
  }, [board.id, reset]);

  const flashWrong = useCallback((cellId: number) => {
    setWrongCellId(cellId);
    if (wrongTimer.current !== null) window.clearTimeout(wrongTimer.current);
    wrongTimer.current = window.setTimeout(() => setWrongCellId(-1), WRONG_FLASH_MS);
  }, []);

  const handleSelect = useCallback(
    (cellId: number) => {
      if (completedRef.current) return;
      const cell = board.cells[cellId];
      if (!cell || cell.step === 0) return;

      // "Strict" feedback briefly stops the clock after a mistake.
      if (paused) {
        setPaused(false);
        return;
      }

      const now = performance.now();
      if (startRef.current === null) {
        startRef.current = now;
        setStartedAt(now);
      }

      if (cell.step !== nextStep) {
        setMistakes((m) => m + 1);
        setAttemptCount((v) => v + 1);
        if (feedback !== 'off') flashWrong(cellId);
        if (feedback === 'strict') setPaused(true);
        return;
      }

      const next = new Set(found);
      next.add(cellId);
      setFound(next);
      setAttemptCount(0);
      setShowNudge(false);

      const following = nextStep + 1;
      if (following > board.sequenceLength) {
        completedRef.current = true;
        const finishedAt = performance.now();
        onComplete({
          durationMs: Math.max(0, finishedAt - (startRef.current ?? finishedAt)),
          mistakes,
        });
        return;
      }
      setNextStep(following);
    },
    [board, feedback, flashWrong, found, nextStep, onComplete, paused],
  );

  /** Value shown in the "that was X" message after a wrong tap. */
  const progress = found.size;
  const total = board.sequenceLength;

  return (
    <div className="challenge">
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
            {nextCell ? (
              <GlyphChip
                label={nextCell.label}
                glyph={nextCell.glyph}
                ink={cellInk(board, nextCell)}
                size={30}
              />
            ) : null}
          </span>
        </div>
      </div>

      <div className="challenge__stage">
        <BoardSvg
          board={board}
          found={found}
          nextStep={nextStep}
          hint={showNudge ? 'explicit' : hint}
          feedback={feedback}
          wrongCellId={wrongCellId}
          onSelect={handleSelect}
          gridLabel={gridLabel}
        />
      </div>

      <div className="challenge__status">
        {paused ? (
          <p className="challenge__paused">{t('play.blocked')}</p>
        ) : startedAt === null ? (
          <p className="muted">{t('play.start_hint')}</p>
        ) : wrongCell && wrongCell.step > 0 ? (
          <p className="challenge__wrong">
            {t('play.wrong_before')}
            <GlyphChip
              label={wrongCell.label}
              glyph={wrongCell.glyph}
              ink={cellInk(board, wrongCell)}
              size={20}
            />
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
