import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LevelBoard } from './core/types';
import { generateBatch } from './core/generate';
import { randomSeed } from './core/rng';
import { getTier, gridKey } from './config/tiers';
import { applyTier, sanitizeSetup, setupGrid, variantsForMode, type SetupState } from './state/setup';
import { bestFor, clearResults, loadState, recordResult, saveState } from './state/storage';
import type { ResultEntry } from './state/storage';
import { SetupPanel } from './components/SetupPanel';
import { ChallengeView, type ChallengeResult } from './components/ChallengeView';
import { ResultCard, HistoryPanel } from './components/ResultCard';
import { PrintPreview } from './components/PrintPreview';
import { BoardList } from './components/BoardList';
import { StaticBoard } from './components/StaticBoard';
import { LocaleSwitcher } from './components/LocaleSwitcher';
import { useT } from './i18n';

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
  /**
   * Seeds for boards the parent explicitly asked to replace. A board that was
   * re-rolled gets its own random seed, so "another board" really is another
   * board — even when the batch itself is pinned by a seed.
   */
  const [boardSeeds, setBoardSeeds] = useState<readonly (string | undefined)[]>([]);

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
  // Stable identity: callbacks that only need the dimensions should not be
  // rebuilt on every keystroke in the seed field.
  const grid = useMemo(
    () => setupGrid(setup),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setup.gridRows, setup.gridCols],
  );

  /**
   * How many boards this configuration actually produces.
   *
   * Playing is one board at a time, so a screen-only setup is a single board;
   * the count is a print-batch size and only exists when something is going
   * to be printed.
   */
  const boardCount = setup.mode === 'screen' ? 1 : setup.count;

  /**
   * The batch is derived state, not something we keep around.
   *
   * It regenerates whenever anything that affects the output changes, so the
   * preview and the PDF can never describe a different batch from the one the
   * current settings describe — otherwise a parent could set up an expert
   * honeycomb and download the stale 5×5 number batch that was on screen when
   * they arrived.
   *
   * `shuffleNonce` is what "a different batch" bumps. A seeded batch ignores
   * it, which is exactly right: re-asking with a seed must reproduce the same
   * boards.
   */
  /** The variants the current mode produces — a printed board is always forward. */
  const variants = useMemo(() => variantsForMode(setup), [setup]);

  const boards: LevelBoard[] = useMemo(
    () =>
      generateBatch({
        tier,
        grid,
        variants,
        count: boardCount,
        baseSeed: setup.seed.trim() || undefined,
        seeds: boardSeeds,
      }),
    // `variants` is a fresh object per edit, so identity is a valid signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tier, grid.rows, grid.cols, variants, boardCount, setup.seed, shuffleNonce, boardSeeds],
  );

  /**
   * A fresh configuration invalidates any recorded completion and starts again
   * at the first board. Keyed on the configuration itself, not on the board
   * array — otherwise re-rolling one board would throw the parent back to
   * board one.
   */
  useEffect(() => {
    setBoardIndex(0);
    setCompletion(null);
    // A new configuration is a new batch, so the replaced boards go with it.
    setBoardSeeds([]);
  }, [tier.id, grid.rows, grid.cols, variants, boardCount, setup.seed]);

  const handleSetupChange = useCallback((next: SetupState) => {
    setSetup(next);
  }, []);

  const handleTierChange = useCallback((tierId: string) => {
    setSetup((prev) => applyTier(prev, tierId));
  }, []);

  /**
   * A different random set of the same configuration.
   *
   * A seed pins the batch, so asking for another one has to drop it —
   * otherwise the button would hand back the very boards the seed describes,
   * which reads as a dead button. The emptied seed field says plainly that
   * the batch is random now.
   */
  const handleShuffle = useCallback(() => {
    setShuffleNonce((n) => n + 1);
    setExportError(null);
    setRestartNonce((n) => n + 1);
    setBoardSeeds([]);
    setSetup((prev) => (prev.seed ? { ...prev, seed: '' } : prev));
  }, []);

  /**
   * Replace one board with a freshly shuffled one and start it.
   *
   * This is what "another board" has to mean: a different layout, not the same
   * board with the timer reset.
   */
  const handleNewBoard = useCallback((index: number) => {
    setBoardSeeds((prev) => {
      const next = [...prev];
      next[index] = randomSeed();
      return next;
    });
    setCompletion(null);
    setRestartNonce((n) => n + 1);
  }, []);

  /** Start playing the boards that are already on screen. */
  const handleStart = useCallback((index = 0) => {
    setCompletion(null);
    setBoardIndex(index);
    setRestartNonce((n) => n + 1);
    setScreen('play');
  }, []);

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
        perPage: setup.boardsPerPage,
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
  }, [boards, grid, setup.orientation, setup.boardsPerPage, t, tier.id]);

  const canPlay = setup.mode === 'screen';
  const canPrint = setup.mode === 'print';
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
        <main className="layout layout--setup">
          <div className="layout__main">
            <SetupPanel
              setup={setup}
              onChange={handleSetupChange}
              onTierChange={handleTierChange}
              canPrint={canPrint}
            />
          </div>

          <aside className="layout__side">
            <section className="export">
              <div className="export__bar">
                {canPlay ? (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => handleStart(0)}
                  >
                    {t('setup.start')}
                  </button>
                ) : null}
                {canPrint ? (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    {exporting ? t('pdf.preparing') : t('pdf.download')}
                  </button>
                ) : null}
                {/* Printing replaces the whole batch (so the seed that pinned
                    it goes); playing replaces the one board that is there. */}
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={canPrint ? handleShuffle : () => handleNewBoard(0)}
                >
                  {canPrint ? t('setup.new_batch') : t('setup.new_board')}
                </button>
                {exporting ? (
                  <progress className="export__progress" max={1} value={exportProgress} />
                ) : null}
                {exportError ? <p className="export__error">{exportError}</p> : null}
              </div>

              {/* Each mode shows the thing it produces: the board you are
                  about to play, or the pages you are about to print. */}
              {showPrint ? (
                <PrintPreview boards={boards} orientation={setup.orientation} perPage={setup.boardsPerPage} />
              ) : (
                <div className="board-preview">
                  {boards[0] ? <StaticBoard board={boards[0]} /> : null}
                </div>
              )}
            </section>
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
                  onNewBoard={() => handleNewBoard(boardIndex)}
                  onNext={() => goToBoard(boardIndex + 1)}
                  onExit={() => setScreen('setup')}
                />
              ) : (
                <ChallengeView
                  key={`${currentBoard.id}-${restartNonce}`}
                  board={currentBoard}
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
            <BoardList
              boards={boards}
              tierLabel={t(`tier.${tier.id}`)}
              grid={grid}
              selectedIndex={boardIndex}
              bestMs={bestMs}
              onSelect={goToBoard}
            />
          </aside>
        </main>
      )}
    </div>
  );
}
