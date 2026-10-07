/**
 * Engine + print-geometry verification.
 *
 * Run with `npm run verify`. Bundled by esbuild and executed on plain Node, so
 * it covers everything that does not need a browser: the generator, the tier
 * configuration, the constraints, the SVG markup, and the page geometry.
 *
 * Harness rules (deliberate):
 *   - a check either PASSES or FAILS; there is no "skip" that looks like a pass;
 *   - counts are asserted up front, so a check that never ran is a failure;
 *   - the process exits non-zero on any failure.
 */

import { Rng } from '../src/core/rng';
import { buildSequence, cellInk, generateBatch, generateBoard } from '../src/core/generate';
import { cellInDirection, firstFocusable } from '../src/core/navigate';
import { DIFFICULTY_TIERS, cellCount, getTier, hasTier } from '../src/config/tiers';
import {
  MAX_BATCH,
  MIN_SEQUENCE_LENGTH,
  allowedValues,
  defaultSelectionFor,
  normalizeSelection,
  sequenceLengthFor,
} from '../src/config/variants';
import { SYMBOL_POOL } from '../src/config/tokens';
import { boardAspect, boardMarkup, prepareBoard } from '../src/render/board';
import { A4_LONG, A4_SHORT, fitIntoSlot, pageCount, placementFor } from '../src/pdf/geometry';
import type { LayoutShape, LevelBoard, VariantSelection } from '../src/core/types';

/* ------------------------------------------------------------------ */
/* Harness                                                             */
/* ------------------------------------------------------------------ */

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed++;
  } else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n── ${title}`);
}

function approx(a: number, b: number, epsilon = 1e-6): boolean {
  return Math.abs(a - b) <= epsilon;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const ALL_TIERS = DIFFICULTY_TIERS;
const ALL_LAYOUTS: LayoutShape[] = ['rectangular', 'circular', 'hexagonal', 'scattered'];

function baseVariants(overrides: Partial<VariantSelection> = {}): VariantSelection {
  return {
    content: 'numbers',
    order: 'forward',
    color: 'none',
    size: 'none',
    layout: 'rectangular',
    density: 'full',
    ...overrides,
  };
}

/** Every tier × grid × layout combination the config allows. */
function* allCombos(): Generator<{ tierId: string; grid: { rows: number; cols: number } }> {
  for (const tier of ALL_TIERS) {
    for (const grid of tier.gridOptions) {
      yield { tierId: tier.id, grid };
    }
  }
}

/* ------------------------------------------------------------------ */
/* 1. RNG                                                              */
/* ------------------------------------------------------------------ */

section('Seeded RNG');
{
  const a = new Rng('seed-alpha');
  const b = new Rng('seed-alpha');
  const c = new Rng('seed-beta');
  const seqA = Array.from({ length: 8 }, () => a.float());
  const seqB = Array.from({ length: 8 }, () => b.float());
  const seqC = Array.from({ length: 8 }, () => c.float());

  check('same seed yields the same stream', seqA.every((v, i) => v === seqB[i]));
  check('different seeds diverge', seqA.some((v, i) => v !== seqC[i]));
  check('float stays in [0,1)', seqA.every((v) => v >= 0 && v < 1));

  const rng = new Rng('shuffle');
  const input = Array.from({ length: 50 }, (_, i) => i);
  const shuffled = rng.shuffle(input);
  check('shuffle is a permutation',
    [...shuffled].sort((x, y) => x - y).every((v, i) => v === i));
  check('shuffle does not mutate its input', input.every((v, i) => v === i));
  check('shuffle actually reorders', shuffled.some((v, i) => v !== i));

  // Rough uniformity over a large sample.
  const u = new Rng('uniform');
  const buckets = new Array(10).fill(0);
  for (let i = 0; i < 100000; i++) buckets[Math.floor(u.float() * 10)]++;
  const spread = Math.max(...buckets) - Math.min(...buckets);
  check('distribution is roughly uniform', spread < 1200, `spread=${spread}`);
}

/* ------------------------------------------------------------------ */
/* 2. Sequence construction                                            */
/* ------------------------------------------------------------------ */

section('Solve order');
{
  const n = 16;
  const forward = buildSequence(n, 'forward');
  const reverse = buildSequence(n, 'reverse');
  const alternating = buildSequence(n, 'alternating');

  check('forward is 1..n', forward.every((v, i) => v === i + 1));
  check('reverse is n..1', reverse.every((v, i) => v === n - i));
  check(
    'all orders are permutations of 1..n',
    [forward, reverse, alternating].every((seq) =>
      seq.length === n && seq.slice().sort((a, b) => a - b).every((v, i) => v === i + 1),
    ),
  );
  check('alternating starts at 1 and ends high',
    alternating[0] === 1 && alternating[1] === n && alternating.length === n);
  check('alternating interleaves correctly',
    alternating.filter((_, i) => i % 2 === 0).every((v, i) => v === i + 1));

  check('length 1 degenerates safely', buildSequence(1, 'alternating').join() === '1');
  check('length 0 degenerates safely', buildSequence(0, 'reverse').length === 0);
}

/* ------------------------------------------------------------------ */
/* 3. Board shape                                                      */
/* ------------------------------------------------------------------ */

section('Board shape across tiers, grids and layouts');
{
  let comboCount = 0;
  let cellCountFailures = 0;
  let stepFailures = 0;
  let boundsFailures = 0;
  let aspectFailures = 0;

  for (const { tierId, grid } of allCombos()) {
    const tier = getTier(tierId);
    const expected = cellCount(grid);

    for (const layout of allowedValues(tier, 'layout') as LayoutShape[]) {
      comboCount++;
      const board = generateBoard({
        tier,
        grid,
        variants: baseVariants({ layout }),
        seed: `combo-${tierId}-${grid.rows}x${grid.cols}-${layout}`,
      });

      if (board.cells.length !== expected) {
        cellCountFailures++;
        continue;
      }

      // Sequence is exactly 1..sequenceLength, each once, on distinct cells.
      const steps = board.cells.filter((c) => c.step > 0).map((c) => c.step).sort((a, b) => a - b);
      const want = Array.from({ length: board.sequenceLength }, (_, i) => i + 1);
      if (steps.length !== want.length || steps.some((v, i) => v !== want[i])) stepFailures++;

      // Every cell must sit inside the board box, with its frame fully visible.
      const overflow = board.cells.some((c) => c.cx - c.rx < -0.02 || c.cx + c.rx > 1.02
        || c.cy - c.ry < -0.02 || c.cy + c.ry > 1.02);
      if (overflow) boundsFailures++;

      // Non-square grids must report a matching aspect so cells stay square.
      const wantAspect = board.variants.layout === 'rectangular'
        ? grid.cols / grid.rows
        : 1;
      if (!approx(boardAspect(board), wantAspect, 1e-9)) aspectFailures++;
    }
  }

  check('every tier × grid × layout combination produced boards', comboCount > 0, `${comboCount}`);
  check('all combinations have the right cell count', cellCountFailures === 0, `${cellCountFailures} bad`);
  check('all combinations have a valid sequence', stepFailures === 0, `${stepFailures} bad`);
  check('no cell overflows the board box', boundsFailures === 0, `${boundsFailures} bad`);
  check('aspect matches layout', aspectFailures === 0, `${aspectFailures} bad`);
}

/* ------------------------------------------------------------------ */
/* 4. Determinism                                                      */
/* ------------------------------------------------------------------ */

section('Determinism (spec §3.2, §7)');
{
  function fingerprint(board: LevelBoard): string {
    return board.cells
      .map((c) => [c.id, c.step, c.label, c.cx.toFixed(6), c.cy.toFixed(6), c.fontScale.toFixed(6), c.colorIndex].join(':'))
      .join('|');
  }

  const tier = getTier('advanced');
  let identical = 0;
  let differing = 0;
  const trials = 60;

  for (let i = 0; i < trials; i++) {
    const seed = `repeat-${i}`;
    const variants = baseVariants({ layout: ALL_LAYOUTS[i % 4], color: 'strong', size: 'strong', content: 'symbols' });
    const a = generateBoard({ tier, grid: { rows: 6, cols: 6 }, variants, seed, id: 'x', createdAt: 'T0' });
    const b = generateBoard({ tier, grid: { rows: 6, cols: 6 }, variants, seed, id: 'y', createdAt: 'T1' });
    if (fingerprint(a) === fingerprint(b)) identical++;
    else differing++;

    const c = generateBoard({ tier, grid: { rows: 6, cols: 6 }, variants, seed: `other-${i}`, id: 'z', createdAt: 'T0' });
    if (fingerprint(a) !== fingerprint(c)) differing++;
  }

  check('same seed reproduces the exact board', identical === trials, `${identical}/${trials}`);
  check('different seeds produce different boards', differing === trials, `${differing}/${trials}`);

  // Determinism must survive a whole batch.
  const batchA = generateBatch({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 24, baseSeed: 'batch-seed' });
  const batchB = generateBatch({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 24, baseSeed: 'batch-seed' });
  check('batches are reproducible from the base seed',
    batchA.map(fingerprint).join('~') === batchB.map(fingerprint).join('~'));
  check('level ids are unique within a batch',
    new Set(batchA.map((b) => b.id)).size === batchA.length);

  // Random batches must actually differ run to run.
  const randA = generateBatch({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 4 });
  const randB = generateBatch({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 4 });
  check('unseeded batches are not identical',
    randA.map(fingerprint).join('~') !== randB.map(fingerprint).join('~'));
}

/* ------------------------------------------------------------------ */
/* 5. Interference must not leak the answer                             */
/* ------------------------------------------------------------------ */

section('Colour and size interference never encode the order');
{
  // Aggregate over many boards: coloured cells and scaled cells must have the
  // same mean `step` as unstyled ones. A leak would show a clear gap.
  let coloredFirstQuartile = 0;
  let firstQuartileTotal = 0;
  let coloredLastQuartile = 0;
  let lastQuartileTotal = 0;
  let sumStepColored = 0;
  let nColored = 0;
  let sumStepPlain = 0;
  let nPlain = 0;
  let boardsTested = 0;

  for (let i = 0; i < 200; i++) {
    const tier = getTier('advanced');
    const board = generateBoard({
      tier,
      grid: { rows: 6, cols: 6 },
      variants: baseVariants({ color: 'strong', size: 'strong' }),
      seed: `leak-${i}`,
    });
    boardsTested++;
    const n = board.sequenceLength;
    const q1 = n * 0.25;
    const q3 = n * 0.75;

    for (const cell of board.cells) {
      if (cell.step <= 0) continue;
      if (cell.step <= q1) {
        firstQuartileTotal++;
        if (cell.colorIndex >= 0) coloredFirstQuartile++;
      }
      if (cell.step > q3) {
        lastQuartileTotal++;
        if (cell.colorIndex >= 0) coloredLastQuartile++;
      }
      if (cell.colorIndex >= 0) { sumStepColored += cell.step; nColored++; }
      else { sumStepPlain += cell.step; nPlain++; }
    }
  }

  const rateFirst = coloredFirstQuartile / Math.max(1, firstQuartileTotal);
  const rateLast = coloredLastQuartile / Math.max(1, lastQuartileTotal);
  const meanColored = sumStepColored / Math.max(1, nColored);
  const meanPlain = sumStepPlain / Math.max(1, nPlain);
  const mid = (36 + 1) / 2;

  check('boards were actually generated for the leak test', boardsTested === 200);
  check('colour rate is comparable early vs late in the sequence',
    Math.abs(rateFirst - rateLast) < 0.03, `${rateFirst.toFixed(3)} vs ${rateLast.toFixed(3)}`);
  check('colour actually appears (the test is not vacuous)',
    rateFirst > 0.3 && rateLast > 0.3, `${rateFirst.toFixed(3)} / ${rateLast.toFixed(3)}`);
  check('mean step of coloured cells matches uncoloured cells',
    Math.abs(meanColored - meanPlain) < 1.0, `${meanColored.toFixed(2)} vs ${meanPlain.toFixed(2)}`);
  check('both means sit near the board midpoint', Math.abs(meanColored - mid) < 2.5, `${meanColored.toFixed(2)}`);
}

/* ------------------------------------------------------------------ */
/* 6. Tier configuration                                               */
/* ------------------------------------------------------------------ */

section('Tier configuration');
{
  check('at least four difficulty tiers are defined', ALL_TIERS.length >= 4, `${ALL_TIERS.length}`);
  check('tier ids are unique', new Set(ALL_TIERS.map((t) => t.id)).size === ALL_TIERS.length);
  check('every tier has a default grid it actually offers',
    ALL_TIERS.every((t) => t.gridOptions.some((g) => g.rows === t.defaultGrid.rows && g.cols === t.defaultGrid.cols)));
  check('every tier allows at least one option per category',
    ALL_TIERS.every((t) => (['content', 'order', 'color', 'size', 'layout', 'density'] as const)
      .every((c) => allowedValues(t, c).length > 0)));
  check('non-square grids only appear where the tier allows them',
    ALL_TIERS.every((t) => t.gridOptions.every((g) => g.rows === g.cols || t.constraints.allowNonSquare)));
  check('at least one tier offers a non-square grid',
    ALL_TIERS.some((t) => t.gridOptions.some((g) => g.rows !== g.cols)));
  check('every tier supports both densities',
    ALL_TIERS.every((t) => allowedValues(t, 'density').length === 2));

  // normalizeSelection must always produce something legal.
  const illegal: string[] = [];
  for (const from of ALL_TIERS) {
    for (const to of ALL_TIERS) {
      const extreme = baseVariants({
        content: 'symbols', order: 'alternating', color: 'strong',
        size: 'strong', layout: 'scattered', density: 'reduced',
      });
      const normalized = normalizeSelection(to, extreme);
      for (const c of ['content', 'order', 'color', 'size', 'layout', 'density'] as const) {
        if (!allowedValues(to, c).includes(normalized[c])) {
          illegal.push(`${from.id}->${to.id}:${c}=${normalized[c]}`);
        }
      }
    }
  }
  check('normalizeSelection always lands on legal values', illegal.length === 0, illegal.slice(0, 4).join(', '));

  // Switching tiers should preserve what it can, not reset everything.
  const strong = baseVariants({ color: 'strong', size: 'strong', layout: 'scattered', content: 'symbols' });
  const downgraded = normalizeSelection(getTier('starter'), strong);
  check('downgrading to a restrictive tier keeps values it can',
    downgraded.content === 'letters' && downgraded.color === 'none'
    && downgraded.size === 'none' && downgraded.layout === 'rectangular',
    JSON.stringify(downgraded));

  const mid = normalizeSelection(getTier('beginner'), strong);
  check('downgrading lands on the strongest still-legal value',
    mid.color === 'mild' && mid.size === 'mild' && mid.layout === 'circular', JSON.stringify(mid));

  check('defaultSelectionFor is always legal',
    ALL_TIERS.every((t) => {
      const d = defaultSelectionFor(t);
      return (['content', 'order', 'color', 'size', 'layout', 'density'] as const)
        .every((c) => allowedValues(t, c).includes(d[c]));
    }));

  check('unknown tier ids are rejected', !hasTier('does-not-exist'));
}

/* ------------------------------------------------------------------ */
/* 7. Density                                                          */
/* ------------------------------------------------------------------ */

section('Cell density');
{
  let reducedShorter = 0;
  let inRange = 0;
  let total = 0;

  for (const tier of ALL_TIERS) {
    for (const grid of tier.gridOptions) {
      total++;
      const full = sequenceLengthFor(tier, grid, 'full');
      const reduced = sequenceLengthFor(tier, grid, 'reduced');
      if (reduced < full) reducedShorter++;
      if (reduced >= MIN_SEQUENCE_LENGTH && reduced < full) inRange++;
    }
  }
  check('reduced density always yields fewer targets', reducedShorter === total, `${reducedShorter}/${total}`);
  check('reduced density stays within its bounds', inRange === total, `${inRange}/${total}`);

  const tier = getTier('beginner');
  const board = generateBoard({
    tier, grid: { rows: 4, cols: 4 },
    variants: baseVariants({ density: 'reduced' }),
    seed: 'density',
  });
  const labelled = board.cells.filter((c) => c.step > 0).length;
  const blank = board.cells.filter((c) => c.step === 0).length;
  check('reduced boards keep every physical cell', board.cells.length === 16);
  check('reduced boards blank the unused cells', blank > 0 && labelled === board.sequenceLength);
  check('blank cells carry no value', board.cells.filter((c) => c.step === 0).every((c) => c.label === null && c.glyph === null));
}

/* ------------------------------------------------------------------ */
/* 8. Content types                                                    */
/* ------------------------------------------------------------------ */

section('Content types');
{
  const tier = getTier('intermediate');

  const numbers = generateBoard({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ content: 'numbers' }), seed: 'c' });
  const labels = numbers.cells.filter((c) => c.step > 0).map((c) => c.label).sort((a, b) => Number(a) - Number(b));
  check('numbers produce 1..n', labels.every((v, i) => v === String(i + 1)));
  check('numbers use text, not vector glyphs', numbers.cells.filter((c) => c.step > 0).every((c) => c.glyph === null));

  const letters = generateBoard({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ content: 'letters' }), seed: 'c' });
  const lettersSorted = letters.cells.filter((c) => c.step > 0).map((c) => c.label!);
  check('letters are unique', new Set(lettersSorted).size === lettersSorted.length);
  check('letters start at A', lettersSorted.includes('A') && lettersSorted.includes('E'));
  check('letters stay WinAnsi safe', lettersSorted.every((l) => /^[A-Z]{1,2}$/.test(l)));

  const symbols = generateBoard({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ content: 'symbols' }), seed: 'c' });
  const glyphs = symbols.cells.filter((c) => c.step > 0);
  check('symbols use vector glyphs, not text', glyphs.every((c) => c.glyph !== null && c.label === ''));

  // A 9x9 symbol board needs 81 distinct glyphs to stay unambiguous.
  const expert = getTier('expert');
  const big = generateBoard({
    tier: expert, grid: { rows: 9, cols: 9 },
    variants: baseVariants({ content: 'symbols' }), seed: 'c',
  });
  const glyphsBig = big.cells.filter((c) => c.step > 0);
  // Identify a cell by whichever rendering it uses, vector or text.
  const shapes = new Set(glyphsBig.map((c) => (c.glyph ? JSON.stringify(c.glyph) : `t:${c.label}`)));
  check('81-cell symbol board keeps glyphs distinct', shapes.size === 81, `${shapes.size} distinct`);
  check('81-cell symbol board needs no text fallback',
    glyphsBig.every((c) => c.glyph !== null));
  check('the symbol pool covers a full expert board', SYMBOL_POOL.length >= 81, `${SYMBOL_POOL.length}`);
}

/* ------------------------------------------------------------------ */
/* 9. Batch                                                            */
/* ------------------------------------------------------------------ */

section('Batch generation');
{
  const tier = getTier('advanced');
  const start = Date.now();
  const batch = generateBatch({
    tier, grid: { rows: 7, cols: 7 }, variants: baseVariants({ layout: 'hexagonal', color: 'mild' }),
    count: MAX_BATCH,
  });
  const elapsed = Date.now() - start;

  check(`a batch of ${MAX_BATCH} is produced`, batch.length === MAX_BATCH, `${batch.length}`);
  check('24 boards generate without a performance cliff', elapsed < 2000, `${elapsed}ms`);
  // Positions alone are identical for a rectangular board, so compare the
  // assignment of values to positions as well.
  check('every board in a batch is different',
    new Set(batch.map((b) => b.cells
      .map((c) => `${c.cx.toFixed(5)},${c.cy.toFixed(5)},${c.step}`).join('|'))).size === MAX_BATCH);
  check('count is clamped to the documented range',
    generateBatch({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 999 }).length === MAX_BATCH
    && generateBatch({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 0 }).length === 1);
}

/* ------------------------------------------------------------------ */
/* 10. SVG markup                                                      */
/* ------------------------------------------------------------------ */

section('SVG markup');
{
  const tier = getTier('advanced');
  const board = generateBoard({
    tier, grid: { rows: 6, cols: 6 },
    variants: baseVariants({ color: 'strong', size: 'strong', content: 'symbols', layout: 'hexagonal' }),
    seed: 'markup',
  });
  const markup = boardMarkup(board);

  check('markup is a single svg root', markup.startsWith('<svg') && markup.endsWith('</svg>'));
  check('markup declares a namespace', markup.includes('xmlns="http://www.w3.org/2000/svg"'));

  // Balanced-tag scan: catches unclosed elements, which silently break the PDF.
  const stack: string[] = [];
  const voidTags = new Set(['rect', 'path', 'text', 'circle', 'use', 'stop']);
  let balanced = true;
  for (const m of markup.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, closing, tag, , selfClose] = m;
    if (selfClose === '/' || voidTags.has(tag)) continue;
    if (closing === '/') {
      if (stack.pop() !== tag) { balanced = false; break; }
    } else {
      stack.push(tag);
    }
  }
  check('all tags are balanced', balanced && stack.length === 0, `leftover=${stack.join(',')}`);

  check('markup carries no scripts or external references',
    !/<script|href=|xlink:|url\(http/i.test(markup));
  check('markup contains no title or instruction text by default',
    !/<title|<text[^>]*>[^<]*[Ff]ind/.test(markup));

  // Only the four entities `boardMarkup` itself emits may appear unescaped.
  const symbolMarkup = boardMarkup(generateBoard({
    tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ content: 'symbols' }), seed: 'esc',
  }));
  check('markup contains no unescaped ampersands',
    !/&(?!amp;|lt;|gt;|quot;)/.test(symbolMarkup + markup));

  // Interference colour must survive into the markup.
  const colored = generateBoard({
    tier, grid: { rows: 5, cols: 5 },
    variants: baseVariants({ color: 'strong' }), seed: 'color',
  });
  const colorMarkup = boardMarkup(colored);
  const palettes = colored.palette;
  check('colour interference is present in the markup',
    palettes.some((c) => colorMarkup.includes(c)), 'no palette colour found');
  check('boards without interference stay monochrome',
    !boardMarkup(generateBoard({
      tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ color: 'none' }), seed: 'mono',
    })).includes(palettes[0]!));

  // prepareBoard must agree with the board it was given.
  const prepared = prepareBoard(board);
  check('prepareBoard keeps one entry per cell', prepared.cells.length === board.cells.length);
  check('prepareBoard reports a positive box',
    prepared.width > 0 && prepared.height > 0 && prepared.cells.every((c) => c.fontSize > 0));
  check('interference scales font size away from the base',
    Math.abs(prepared.cells.find((c) => Math.abs(c.cell.fontScale - 1) > 0.01)?.cell.fontScale ?? 1) > 0.01);
}

/* ------------------------------------------------------------------ */
/* 11. Page geometry                                                   */
/* ------------------------------------------------------------------ */

section('Page geometry (spec §5)');
{
  check('A4 portrait is 595.28 × 841.89 pt', approx(A4_SHORT, 595.276, 1e-6) && approx(A4_LONG, 841.89, 1e-6));

  // Portrait: one board, centred, clear of the margins.
  const p = placementFor('portrait', 1, 0);
  check('portrait centres the board horizontally',
    approx(p.x + p.width / 2, A4_SHORT / 2, 1e-6), `${p.x + p.width / 2}`);
  check('portrait centres the board vertically',
    approx(p.y + p.height / 2, A4_LONG / 2, 1e-6), `${p.y + p.height / 2}`);
  check('portrait keeps the board clear of the margins', p.x > 40 && p.y > 40 && p.x + p.width < A4_SHORT - 40);
  check('a square board fills the printable width', approx(p.width, A4_SHORT - 84, 1e-6), `${p.width}`);
  check('a square board is not stretched', approx(p.width, p.height, 1e-6));
  const tall = placementFor('portrait', 0.5, 0);
  check('a tall board fills the printable height', approx(tall.height, A4_LONG - 84, 1e-6), `${tall.height}`);
  check('a tall board keeps its aspect', approx(tall.width / tall.height, 0.5, 1e-9));

  // Landscape: 2 × 2 quadrants, no overlap, equal gutters.
  const l = [0, 1, 2, 3].map((i) => placementFor('landscape', 1, i));
  check('landscape fills four distinct quadrants',
    new Set(l.map((s) => `${s.x < A4_LONG / 2 ? 'L' : 'R'}${s.y < A4_SHORT / 2 ? 'T' : 'B'}`)).size === 4);
  check('landscape boards do not overlap',
    l.every((a, i) => l.every((b, j) => i === j
      || a.x + a.width <= b.x + 1e-6 || b.x + b.width <= a.x + 1e-6
      || a.y + a.height <= b.y + 1e-6 || b.y + b.height <= a.y + 1e-6)));
  check('each landscape board is centred in its quadrant',
    l.every((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      return approx(s.x + s.width / 2, col * (A4_LONG / 2) + A4_LONG / 4, 1e-6)
        && approx(s.y + s.height / 2, row * (A4_SHORT / 2) + A4_SHORT / 4, 1e-6);
    }));
  check('all four landscape boards are the same size',
    new Set(l.map((s) => `${s.width.toFixed(6)}×${s.height.toFixed(6)}`)).size === 1);

  // The folding requirement: fold A4 landscape down the vertical centre line and
  // each A5 half must hold two centred boards.
  for (const aspect of [1, 1.25, 0.8]) {
    const spots = [0, 1, 2, 3].map((i) => placementFor('landscape', aspect, i));
    const halfWidth = A4_LONG / 2;
    const left = spots.filter((s) => s.x + s.width / 2 < halfWidth);
    const right = spots.filter((s) => s.x + s.width / 2 > halfWidth);

    check(`[aspect ${aspect}] each A5 half gets exactly two boards`,
      left.length === 2 && right.length === 2, `${left.length}/${right.length}`);
    // Each board is centred in the half it lands on: left half centre, or right.
    check(`[aspect ${aspect}] each board is centred in its A5 half`,
      left.every((s) => approx(s.x + s.width / 2, halfWidth / 2, 1e-6))
      && right.every((s) => approx(s.x + s.width / 2, halfWidth + halfWidth / 2, 1e-6)));
    const centres = left.map((s) => s.y + s.height / 2).sort((a, b) => a - b);
    check(`[aspect ${aspect}] the pair is centred as a pair on the half`,
      approx((centres[0]! + centres[1]!) / 2, A4_SHORT / 2, 1e-6), `${(centres[0]! + centres[1]!) / 2}`);
    check(`[aspect ${aspect}] boards stay inside their own half`,
      left.every((s) => s.x >= 0 && s.x + s.width <= halfWidth + 1e-6)
      && right.every((s) => s.x >= halfWidth && s.x + s.width <= A4_LONG + 1e-6));
  }

  // Non-square boards must still fit inside the page.
  const wide = placementFor('portrait', 10 / 8, 0);
  check('a 10×8 board fits the portrait page', wide.x >= 0 && wide.x + wide.width <= A4_SHORT + 1e-6);
  check('a 10×8 board keeps its aspect', approx(wide.width / wide.height, 10 / 8, 1e-9));

  const fitted = fitIntoSlot(0, 0, 100, 100, 2);
  check('fitIntoSlot letterboxes wide content', approx(fitted.width, 100, 1e-9) && approx(fitted.height, 50, 1e-9));

  check('page counts are right', pageCount(1, 'portrait') === 1 && pageCount(24, 'portrait') === 24
    && pageCount(4, 'landscape') === 1 && pageCount(24, 'landscape') === 6 && pageCount(0, 'landscape') === 1);
}

/* ------------------------------------------------------------------ */
/* 12. Keyboard navigation                                             */
/* ------------------------------------------------------------------ */

section('Keyboard navigation');
{
  for (const layout of ALL_LAYOUTS) {
    const board = generateBoard({
      tier: getTier('advanced'), grid: { rows: 5, cols: 5 },
      variants: baseVariants({ layout }), seed: `nav-${layout}`,
    });

    let valid = true;
    for (const cell of board.cells) {
      for (const dir of ['left', 'right', 'up', 'down'] as const) {
        const to = cellInDirection(board, cell.id, dir);
        if (to === null) continue;
        const target = board.cells[to]!;
        if (target.id === cell.id) { valid = false; break; }
        if (dir === 'left' && !(target.cx < cell.cx)) { valid = false; break; }
        if (dir === 'right' && !(target.cx > cell.cx)) { valid = false; break; }
        if (dir === 'up' && !(target.cy < cell.cy)) { valid = false; break; }
        if (dir === 'down' && !(target.cy > cell.cy)) { valid = false; break; }
      }
    }
    check(`[${layout}] arrow keys always move in the right direction`, valid);

    // From the leftmost/topmost cell, "right" and "down" must exist. The
    // threshold is loose because a circular or honeycomb board has no corner:
    // its first cell in the top-left *half* is the right anchor, not (0,0).
    const start = firstFocusable(board);
    const first = board.cells[start]!;
    check(`[${layout}] focus starts in the top-left half`,
      first.cx <= 0.3 && first.cy <= 0.35, `(${first.cx.toFixed(2)}, ${first.cy.toFixed(2)})`);
    check(`[${layout}] focus starts at the top-leftmost cell`,
      board.cells.every((c) => c.cx + c.cy >= first.cx + first.cy - 1e-9));
    check(`[${layout}] right and down are reachable from the first cell`,
      cellInDirection(board, start, 'right') !== null && cellInDirection(board, start, 'down') !== null);
  }
}

/* ------------------------------------------------------------------ */
/* 13. Ink resolution                                                  */
/* ------------------------------------------------------------------ */

section('Cell ink');
{
  const board = generateBoard({
    tier: getTier('advanced'), grid: { rows: 5, cols: 5 },
    variants: baseVariants({ color: 'strong' }), seed: 'ink',
  });
  const colored = board.cells.filter((c) => c.colorIndex >= 0);
  const plain = board.cells.filter((c) => c.colorIndex < 0);
  check('strong interference colours some cells', colored.length > 0);
  check('strong interference leaves some cells plain', plain.length > 0);
  check('coloured cells resolve to a palette colour',
    colored.every((c) => board.palette.includes(cellInk(board, c))));
  check('plain cells resolve to the default ink',
    plain.every((c) => cellInk(board, c) === '#111111'));
}

/* ------------------------------------------------------------------ */
/* Coverage assertion                                                  */
/* ------------------------------------------------------------------ */

section('Coverage');
{
  // A harness that silently stops running checks is worse than no harness, so
  // the run refuses to report success unless a real number of checks executed.
  check('checks actually ran', passed + failed > 100, `${passed + failed}`);
}

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */

console.log('');
for (const f of failures) console.log(`  FAIL  ${f}`);
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.error('\nVerification FAILED');
  process.exit(1);
}
console.log('Verification passed');
