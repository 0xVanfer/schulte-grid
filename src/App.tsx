import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LevelBoard } from './core/types';
import { generateBatch } from './core/generate';
import { getTier, gridKey } from './config/tiers';
import { formatGrid } from './config/variants';
import { applyTier, sanitizeSetup, setupGrid, type SetupState } from './state/setup';
import { bestFor, clearResults, loadState, recordResult, saveState } from './state/storage';
import type { ResultEntry } from './state/storage';
import { SetupPanel } from './components/SetupPanel';
import { ChallengeView, type ChallengeResult } from './components/ChallengeView';
import { ResultCard, HistoryPanel } from './components/ResultCard';
import { PrintPreview } from './components/PrintPreview';
import { StaticBoard } from './components/StaticBoard';
import { LocaleSwitcher } from './components/LocaleSwitcher';
import { formatDuration, useT } from './i18n';

/**
 * Application shell.
 *
 * Two screens: the selection flow (setup + print preview + history) and the
 * on-screen challenge. All state is local; nothing leaves the browser.
 */

type Screen = 'setup' | 'play';

interface Completion {
  boardId: string;
  durationMs: number;
  mistakes: number;
}

export default function App() {
  const { t } = useT();

  const [setup, setSetup] = useState<SetupState>(() => sanitizeSetup(loadState().lastSetup));
  const [screen, setScreen] = useState<Screen>('setup');
  const [boardIndex, setBoardIndex] = useState(0);
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [results, setResults] = useState<ResultEntry[]>(() => loadState().results);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [restartNonce, setRestartNonce] = useState(0);
  /** Bumped by "Generate boards" to request a different random batch. */
  const [shuffleNonce, setShuffleNonce] = useState(0);

  const hydrated = useRef(false);

  // Persist the selection flow after the first render, so restoring a save does
  // not immediately overwrite it with defaults.
  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    const state = loadState();
    saveState({ ...state, lastSetup: setup });
  }, [setup]);

  const tier = getTier(setup.tierId);
  const grid = setupGrid(setup);

  /**
   * The batch is derived state, not something we keep around.
   *
   * It regenerates whenever anything that affects the output changes, so the
   * preview and the PDF can never describe a different batch from the one the
   * current settings describe — otherwise a parent could set up "Expert,
   * scattered shapes", forget to press Generate, and download the stale 5×5
   * number batch that was on screen when they arrived.
   *
   * `shuffleNonce` is what "Generate boards" bumps to ask for a different random
   * batch. A seeded batch ignores it, which is exactly right: re-pressing
   * Generate with a seed must reproduce the same boards.
   */
  const boards: LevelBoard[] = useMemo(
    () =>
      generateBatch({
        tier,
        grid,
        variants: setup.variants,
        count: setup.count,
        baseSeed: setup.seed.trim() || undefined,
      }),
    // `setup.variants` is a fresh object per edit, so identity is a valid signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tier, grid.rows, grid.cols, setup.variants, setup.count, setup.seed, shuffleNonce],
  );

  // A fresh batch invalidates any recorded completion.
  useEffect(() => {
    setBoardIndex(0);
    setCompletion(null);
  }, [boards]);

  const handleSetupChange = useCallback((next: SetupState) => {
    setSetup(next);
  }, []);

  const handleTierChange = useCallback((tierId: string) => {
    setSetup((prev) => applyTier(prev, tierId));
  }, []);

  const handleGenerate = useCallback(() => {
    setShuffleNonce((n) => n + 1);
    setExportError(null);
    setRestartNonce((n) => n + 1);
    if (setup.mode !== 'print') setScreen('play');
  }, [setup.mode]);

  const currentBoard = boards[boardIndex] ?? null;

  const handleComplete = useCallback(
    (result: ChallengeResult) => {
      if (!currentBoard) return;
      setCompletion({
        boardId: currentBoard.id,
        durationMs: result.durationMs,
        mistakes: result.mistakes,
      });
      const entry: ResultEntry = {
        id: `${currentBoard.id}-${Date.now()}`,
        boardId: currentBoard.id,
        tierId: currentBoard.tierId,
        grid: gridKey(currentBoard.grid),
        variants: currentBoard.variants,
        durationMs: result.durationMs,
        mistakes: result.mistakes,
        completedAt: new Date().toISOString(),
      };
      setResults(recordResult(entry));
    },
    [currentBoard],
  );

  const bestMs = useMemo(() => {
    if (!currentBoard) return null;
    return bestFor(results, currentBoard.tierId, gridKey(currentBoard.grid));
  }, [currentBoard, results]);

  const isRecord = useMemo(() => {
    if (!completion || bestMs === null) return false;
    return completion.durationMs <= bestMs;
  }, [completion, bestMs]);

  const goToBoard = useCallback((index: number) => {
    setCompletion(null);
    setBoardIndex(index);
    setRestartNonce((n) => n + 1);
  }, []);

  const handleExport = useCallback(async () => {
    if (boards.length === 0) return;
    setExporting(true);
    setExportError(null);
    setExportProgress(0);
    try {
      // Loaded on demand: jsPDF pulls in html2canvas and dompurify, which are
      // dead weight for anyone who only plays on screen (spec §7, performance).
      const { exportBoardsPdf } = await import('./pdf/exportPdf');
      await exportBoardsPdf({
        boards,
        orientation: setup.orientation,
        filename: t('pdf.filename', {
          tier: tier.id,
          grid: gridKey(grid),
        }),
        onProgress: (done, totalCount) => setExportProgress(done / totalCount),
      });
    } catch (err) {
      console.error(err);
      setExportError(t('pdf.error'));
    } finally {
      setExporting(false);
    }
  }, [boards, grid, setup.orientation, t, tier.id]);

  const canPlay = setup.mode !== 'print';
  const canPrint = setup.mode !== 'screen';
  const showPrint = canPrint && boards.length > 0;

  return (
    <div className="app">
      <header className="app__header">
        <div>
          <h1 className="app__title">{t('app.title')}</h1>
          <p className="app__tagline muted">{t('app.tagline')}</p>
        </div>
        <div className="app__header-actions">
          <LocaleSwitcher />
          {screen === 'play' ? (
            <button type="button" className="btn btn--ghost" onClick={() => setScreen('setup')}>
              {t('play.exit')}
            </button>
          ) : null}
        </div>
      </header>

      {screen === 'setup' ? (
        <main className="layout">
          <div className="layout__main">
            <SetupPanel
              setup={setup}
              onChange={handleSetupChange}
              onTierChange={handleTierChange}
              onGenerate={handleGenerate}
              canPlay={canPlay}
              canPrint={canPrint}
            />

            {showPrint ? (
              <section className="export">
                <div className="export__bar">
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    {exporting ? t('pdf.preparing') : t('pdf.download')}
                  </button>
                  {exporting ? (
                    <progress className="export__progress" max={1} value={exportProgress} />
                  ) : null}
                  {exportError ? <p className="export__error">{exportError}</p> : null}
                </div>
                <PrintPreview boards={boards} orientation={setup.orientation} />
              </section>
            ) : null}
          </div>

          <aside className="layout__side">
            <HistoryPanel
              results={results}
              onClear={() => {
                clearResults();
                setResults([]);
              }}
            />
          </aside>
        </main>
      ) : (
        <main className="layout layout--play">
          <div className="layout__main">
            {currentBoard ? (
              completion && completion.boardId === currentBoard.id ? (
                <ResultCard
                  board={currentBoard}
                  durationMs={completion.durationMs}
                  mistakes={completion.mistakes}
                  bestMs={bestMs}
                  isRecord={isRecord}
                  hasNext={boardIndex < boards.length - 1}
                  onAgain={() => setRestartNonce((n) => n + 1)}
                  onNext={() => goToBoard(boardIndex + 1)}
                  onExit={() => setScreen('setup')}
                />
              ) : (
                <ChallengeView
                  key={`${currentBoard.id}-${restartNonce}`}
                  board={currentBoard}
                  hint={setup.hint}
                  feedback={setup.feedback}
                  gridLabel={gridKey(currentBoard.grid)}
                  onComplete={handleComplete}
                  onRestart={() => setRestartNonce((n) => n + 1)}
                  onExit={() => setScreen('setup')}
                />
              )
            ) : (
              <p className="muted">{t('setup.empty')}</p>
            )}
          </div>

          <aside className="layout__side">
            <section className="board-list">
              <h2 className="board-list__title">
                {t('preview.heading')} · {t(`tier.${tier.id}`)} · {formatGrid(grid)}
              </h2>
              <div className="board-list__grid">
                {boards.map((board, index) => (
                  <button
                    key={board.id}
                    type="button"
                    className={`board-thumb${index === boardIndex ? ' is-selected' : ''}`}
                    onClick={() => goToBoard(index)}
                    aria-current={index === boardIndex}
                  >
                    <StaticBoard board={board} />
                    <span className="muted">
                      {t('preview.board', { index: index + 1 })}
                    </span>
                  </button>
                ))}
              </div>
              {bestMs !== null ? (
                <p className="muted">
                  {t('result.best')}: {formatDuration(bestMs)}
                </p>
              ) : null}
            </section>
          </aside>
        </main>
      )}
    </div>
  );
}
