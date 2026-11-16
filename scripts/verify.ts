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
import { sanitizeSetup, variantsForMode } from '../src/state/setup';
import { sanitizeResults } from '../src/state/storage';
import { DIFFICULTY_TIERS, cellCount, getTier, hasTier } from '../src/config/tiers';
import {
  MAX_BATCH,
  MIN_BATCH,
  MIN_SEQUENCE_LENGTH,
  VARIANT_CATALOG,
  allowedValues,
  defaultSelectionFor,
  normalizeSelection,
  sequenceLengthFor,
} from '../src/config/variants';
import { boardAspect, boardMarkup, prepareBoard } from '../src/render/board';
import { letterToken } from '../src/config/tokens';
import { layoutAspect } from '../src/core/layout';
import { A4_LONG, A4_SHORT, fitIntoSlot, pageCount, pageGeometry, placementFor } from '../src/pdf/geometry';
import { AVAILABLE_LOCALES, LOCALE_META, RESOURCES } from '../src/i18n/registry';
import type { LayoutShape, LevelBoard, VariantSelection } from '../src/core/types';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
const ALL_LAYOUTS: LayoutShape[] = ['rectangular', 'circular', 'hexagonal'];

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
/* i18n helpers                                                        */
/* ------------------------------------------------------------------ */

/** The locale dictionaries, keyed by locale code. */
const LOCALE_DICTS = RESOURCES as Record<string, Record<string, string>>;

/** The `{name}` tokens inside a template, in order. */
function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!);
}

/**
 * Whether a key the UI asks for will actually produce a string.
 *
 * `translate()` falls back from `<key>_<plural>` to `<key>`, so a base key
 * counts as resolvable when at least one of its plural forms exists.
 */
function resolves(key: string, dict: Record<string, string>): boolean {
  return key in dict || `${key}_one` in dict || `${key}_other` in dict;
}

/** Project root, found by walking up from this bundled script. */
function projectRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, 'src', 'i18n', 'locales', 'en.ts'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('cannot locate the project root');
}

/**
 * Every key the UI asks for, as literals plus the families it builds at runtime.
 *
 * Template-literal keys (`t(`tier.${id}`)`) cannot be read literally; the
 * family prefix they share (`tier.`) is collected instead, and the config
 * checks confirm every value in that family has a label.
 */
function collectKeyUsage(root: string): { literals: Set<string>; families: string[] } {
  const literals = new Set<string>();
  const families = new Set<string>();
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (/\.tsx?$/.test(entry.name)) {
        const source = readFileSync(full, 'utf8');
        for (const match of source.matchAll(/\bt\(\s*'([a-z0-9_.]+)'/g)) literals.add(match[1]!);
        for (const match of source.matchAll(/\bt\(\s*"([a-z0-9_.]+)"/g)) literals.add(match[1]!);
        for (const match of source.matchAll(/\bt\(\s*[`'"]([a-z0-9_.]*)\$/g)) {
          if (match[1]) families.add(match[1]);
        }
      }
    }
  };
  visit(join(root, 'src'));
  return { literals, families: [...families] };
}

/** Every literal `t('...')` key used anywhere in `src/`. */
function collectLiteralKeys(root: string): string[] {
  return [...collectKeyUsage(root).literals];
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
/* 1b. The order on the board itself                                   */
/* ------------------------------------------------------------------ */

section('Solve order on the board');
{
  const n = 9;
  const grid = { rows: 3, cols: 3 };
  const tier = getTier('intermediate');

  for (const order of ['forward', 'reverse', 'alternating'] as const) {
    const board = generateBoard({
      tier,
      grid,
      variants: baseVariants({ order }),
      seed: `order-${order}`,
    });

    // The values in the order the player has to hunt them.
    const hunted = board.cells
      .filter((c) => c.step > 0)
      .sort((a, b) => a.step - b.step)
      .map((c) => c.label);

    check(
      `[${order}] the board is hunted in the chosen order`,
      hunted.join(',') === buildSequence(n, order).join(','),
      hunted.join(','),
    );
    check(
      `[${order}] the first target is the one the mode names`,
      hunted[0] === String(buildSequence(n, order)[0]),
      String(hunted[0]),
    );

    // Every value still appears exactly once.
    const values = board.cells.filter((c) => c.step > 0).map((c) => c.label!).sort((a, b) => Number(a) - Number(b));
    check(
      `[${order}] every value appears once`,
      values.join(',') === buildSequence(n, order).slice().sort((a, b) => a - b).join(','),
      values.join(','),
    );
  }

  // The modes must produce genuinely different boards, not just a different
  // label on the same layout.
  const layouts = (['forward', 'reverse', 'alternating'] as const).map((order) => {
    const board = generateBoard({ tier, grid, variants: baseVariants({ order }), seed: 'same-seed' });
    return board.cells.map((c) => `${c.id}:${c.label}`).join('|');
  });
  check('the three orders lay the board out differently',
    new Set(layouts).size === 3, `${new Set(layouts).size} distinct`);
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

      // Each layout must report the aspect its cells were designed for,
      // otherwise the renderer would stretch them.
      const wantAspect = board.variants.layout === 'rectangular'
        ? grid.cols / grid.rows
        : board.variants.layout === 'hexagonal'
          // Independently derived: a honeycomb is 2·cols+1 wide and
          // √3·rows + 1/√3 tall, in hexagon half-widths.
          ? (2 * grid.cols + 1) / (Math.sqrt(3) * grid.rows + 1 / Math.sqrt(3))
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
/* 3b. Honeycomb tiling                                                */
/* ------------------------------------------------------------------ */

section('Honeycomb tiling (no gaps)');
{
  const grid = { rows: 5, cols: 5 };
  const board = generateBoard({
    tier: getTier('intermediate'),
    grid,
    variants: baseVariants({ layout: 'hexagonal' }),
    seed: 'hex',
  });
  const aspect = boardAspect(board);

  // The tiling, restated independently of the implementation: a regular
  // pointy-top hexagon is 1 wide and 2/√3 tall (half-extents); rows are offset
  // half a width and dropped 3/4 of a height.
  const HW = 1;
  const HH = 2 / Math.sqrt(3);
  const pitchX = 2 * HW;
  const pitchY = 1.5 * HH;
  const width = grid.cols * pitchX + HW;
  const height = pitchY * (grid.rows - 1) + 2 * HH;

  const cellAt = (r: number, c: number) => board.cells[r * grid.cols + c]!;

  const onTiling = board.cells.every((cell, i) => {
    const r = Math.floor(i / grid.cols);
    const c = i % grid.cols;
    const shift = r % 2 === 0 ? 0 : HW;
    return approx(cell.cx, (c * pitchX + shift + HW) / width, 1e-9)
      && approx(cell.cy, (r * pitchY + HH) / height, 1e-9);
  });
  check('every honeycomb cell sits on the exact tiling', onTiling);

  // Neighbours must share an edge, not sit near one. Two regular hexagons that
  // touch have their centres exactly 2·rx apart, in the board's own units.
  const physRx = (cell: { rx: number }) => cell.rx * aspect;
  const horiz = cellAt(0, 0);
  const horizNext = cellAt(0, 1);
  const horizGap = (horizNext.cx - horiz.cx) * aspect - 2 * physRx(horiz);
  check('horizontal neighbours touch exactly', approx(horizGap, 0, 1e-9), `${horizGap}`);

  const diag = cellAt(1, 0);
  const dx = (diag.cx - horiz.cx) * aspect;
  const dy = diag.cy - horiz.cy;
  const diagDistance = Math.hypot(dx, dy);
  check('diagonal neighbours touch exactly',
    approx(diagDistance, 2 * physRx(horiz), 1e-9), `${diagDistance}`);

  // The board is wider than it is tall, because the rows overlap sideways.
  check('a honeycomb board declares a wide aspect', aspect > 1, `${aspect.toFixed(3)}`);

  // And the hexagons themselves are regular, not squashed.
  const ratio = cellAt(0, 0).ry / (cellAt(0, 0).rx * aspect);
  check('honeycomb cells are regular hexagons', approx(ratio, 2 / Math.sqrt(3), 1e-9), `${ratio}`);
}

/* ------------------------------------------------------------------ */
/* 3c. Mode rules                                                      */
/* ------------------------------------------------------------------ */

section('Mode rules');
{
  const setup = {
    tierId: 'intermediate',
    gridRows: 5,
    gridCols: 5,
    variants: baseVariants({ order: 'reverse' }),
    count: 4,
    mode: 'screen' as const,
    orientation: 'landscape' as const,
    boardsPerPage: 4 as const,
    seed: '',
  };

  check('screen practice keeps the chosen order',
    variantsForMode(setup).order === 'reverse');
  check('print always prints in ascending order',
    variantsForMode({ ...setup, mode: 'print' }).order === 'forward');
  check('print keeps every other setting',
    variantsForMode({ ...setup, mode: 'print' }).content
      === variantsForMode(setup).content);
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
    const variants = baseVariants({ layout: ALL_LAYOUTS[i % 3], color: 'strong', size: 'strong', content: 'letters' });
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

  /**
   * Each kind of interference stands on its own. Size interference used to be
   * drawn from the colour share of the board, so switching colour off quietly
   * switched size off with it.
   */
  const rates = (variants: Partial<VariantSelection>) => {
    let scaled = 0;
    let coloured = 0;
    let total = 0;
    for (let i = 0; i < 40; i++) {
      const board = generateBoard({
        tier: getTier('advanced'),
        grid: { rows: 6, cols: 6 },
        variants: baseVariants(variants),
        seed: `size-${i}-${JSON.stringify(variants)}`,
      });
      for (const cell of board.cells) {
        if (cell.step <= 0) continue;
        total++;
        if (Math.abs(cell.fontScale - 1) > 0.01) scaled++;
        if (cell.colorIndex >= 0) coloured++;
      }
    }
    const n = Math.max(1, total);
    return { scaled: scaled / n, coloured: coloured / n, total };
  };

  const sizeOnly = rates({ color: 'none', size: 'strong' });
  const colorOnly = rates({ color: 'strong', size: 'none' });
  const neither = rates({ color: 'none', size: 'none' });

  check('size interference works with the colour interference off',
    sizeOnly.scaled > 0.3, `${sizeOnly.scaled.toFixed(3)} of ${sizeOnly.total} cells`);
  check('colour interference works with the size interference off',
    colorOnly.coloured > 0.3, `${colorOnly.coloured.toFixed(3)} of ${colorOnly.total} cells`);
  check('size interference leaves the colours alone',
    sizeOnly.coloured === 0, `${sizeOnly.coloured.toFixed(3)}`);
  check('colour interference leaves the sizes alone',
    colorOnly.scaled === 0, `${colorOnly.scaled.toFixed(3)}`);
  check('no interference means nothing is styled',
    neither.scaled === 0 && neither.coloured === 0,
    `${neither.scaled.toFixed(3)} / ${neither.coloured.toFixed(3)}`);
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
        content: 'letters', order: 'alternating', color: 'strong',
        size: 'strong', layout: 'hexagonal', density: 'reduced',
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
  const strong = baseVariants({ color: 'strong', size: 'strong', layout: 'hexagonal', content: 'letters' });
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
  check('blank cells carry no value', board.cells.filter((c) => c.step === 0).every((c) => c.label === null));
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
  check('every number cell carries text', numbers.cells.filter((c) => c.step > 0).every((c) => (c.label ?? '').length > 0));

  const letters = generateBoard({ tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ content: 'letters' }), seed: 'c' });
  const lettersSorted = letters.cells.filter((c) => c.step > 0).map((c) => c.label!);
  check('letters are unique', new Set(lettersSorted).size === lettersSorted.length);
  check('letters start at A', lettersSorted.includes('A') && lettersSorted.includes('E'));
  check('letters stay WinAnsi safe', lettersSorted.every((l) => /^[A-Z]{1,2}$/.test(l)));

  // Past Z the alphabet continues in spreadsheet style, so a 81-cell board
  // still has 81 distinct values.
  check('letters continue past Z',
    letterToken(26) === 'Z' && letterToken(27) === 'AA'
    && letterToken(28) === 'AB' && letterToken(53) === 'BA');

  const bigLetters = generateBoard({
    tier: getTier('expert'), grid: { rows: 9, cols: 9 },
    variants: baseVariants({ content: 'letters' }), seed: 'c',
  });
  const bigLabels = bigLetters.cells.filter((c) => c.step > 0).map((c) => c.label!);
  check('an 81-cell letter board keeps every value distinct',
    bigLabels.length === 81 && new Set(bigLabels).size === 81,
    `${new Set(bigLabels).size} distinct`);

  // Numbers and letters are the only content: a child reads both without a
  // legend, and both survive the trip through the PDF's Helvetica font.
  check('no tier offers vector shapes as content',
    ALL_TIERS.every((t) => !allowedValues(t, 'content').includes('symbols')));
  check('no tier offers a scattered layout',
    ALL_TIERS.every((t) => !allowedValues(t, 'layout').includes('scattered')));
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

  /**
   * "Another board" has to mean another board. A per-board seed override
   * replaces exactly that board and leaves the rest of the batch alone.
   */
  const seeded = generateBatch({
    tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 4, baseSeed: 'reroll',
  });
  const rerolled = generateBatch({
    tier, grid: { rows: 5, cols: 5 }, variants: baseVariants(), count: 4, baseSeed: 'reroll',
    seeds: [undefined, 'a-brand-new-board', undefined, undefined],
  });
  const layout = (b: { cells: Array<{ cx: number; cy: number; label: string | null }> }) =>
    b.cells.map((c) => `${c.cx.toFixed(5)},${c.cy.toFixed(5)},${c.label}`).join('|');

  check('a re-rolled board is a different board',
    layout(rerolled[1]!) !== layout(seeded[1]!));
  check('a re-roll leaves the other boards alone',
    layout(rerolled[0]!) === layout(seeded[0]!)
    && layout(rerolled[2]!) === layout(seeded[2]!)
    && layout(rerolled[3]!) === layout(seeded[3]!));
  check('a re-roll keeps the same number of targets',
    rerolled[1]!.sequenceLength === seeded[1]!.sequenceLength);
}

/* ------------------------------------------------------------------ */
/* 10. SVG markup                                                      */
/* ------------------------------------------------------------------ */

section('SVG markup');
{
  const tier = getTier('advanced');
  const board = generateBoard({
    tier, grid: { rows: 6, cols: 6 },
    variants: baseVariants({ color: 'strong', size: 'strong', content: 'letters', layout: 'hexagonal' }),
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
  const letterMarkup = boardMarkup(generateBoard({
    tier, grid: { rows: 5, cols: 5 }, variants: baseVariants({ content: 'letters' }), seed: 'esc',
  }));
  check('markup contains no unescaped ampersands',
    !/&(?!amp;|lt;|gt;|quot;)/.test(letterMarkup + markup));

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

  // One board per page: centred on the sheet, clear of the margins.
  const p = placementFor('portrait', 1, 0, 1);
  check('portrait centres the board horizontally',
    approx(p.x + p.width / 2, A4_SHORT / 2, 1e-6), `${p.x + p.width / 2}`);
  check('portrait centres the board vertically',
    approx(p.y + p.height / 2, A4_LONG / 2, 1e-6), `${p.y + p.height / 2}`);
  check('portrait keeps the board clear of the margins', p.x > 40 && p.y > 40 && p.x + p.width < A4_SHORT - 40);
  check('a square board fills the printable width', approx(p.width, A4_SHORT - 84, 1e-6), `${p.width}`);
  check('a square board is not stretched', approx(p.width, p.height, 1e-6));
  const tall = placementFor('portrait', 0.5, 0, 1);
  check('a tall board fills the printable height', approx(tall.height, A4_LONG - 84, 1e-6), `${tall.height}`);
  check('a tall board keeps its aspect', approx(tall.width / tall.height, 0.5, 1e-9));

  /**
   * The count is the parent's choice and says nothing about the orientation:
   * the same count has to fit — and fit just as well — on both sheet shapes.
   */
  for (const perPage of [1, 2, 4] as const) {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const spots = Array.from({ length: perPage }, (_, i) => placementFor(orientation, 1, i, perPage));
      const page = pageGeometry(orientation);

      check(`[${orientation} × ${perPage}] every board has its own slot`,
        new Set(spots.map((s) => `${s.x.toFixed(3)},${s.y.toFixed(3)}`)).size === perPage);
      check(`[${orientation} × ${perPage}] boards do not overlap`,
        spots.every((a, i) => spots.every((b, j) => i === j
          || a.x + a.width <= b.x + 1e-6 || b.x + b.width <= a.x + 1e-6
          || a.y + a.height <= b.y + 1e-6 || b.y + b.height <= a.y + 1e-6)));
      check(`[${orientation} × ${perPage}] boards stay on the sheet`,
        spots.every((s) => s.x >= -1e-6 && s.y >= -1e-6
          && s.x + s.width <= page.width + 1e-6 && s.y + s.height <= page.height + 1e-6));
      check(`[${orientation} × ${perPage}] all boards are the same size`,
        new Set(spots.map((s) => `${s.width.toFixed(6)}×${s.height.toFixed(6)}`)).size === 1);

      // Orientation must not change how big a board is for the same count.
      const other = orientation === 'portrait' ? 'landscape' : 'portrait';
      const mirrored = placementFor(other, 1, 0, perPage);
      check(`[${perPage} per page] the board is the same size in both orientations`,
        approx(mirrored.width, spots[0]!.width, 1e-6),
        `${spots[0]!.width.toFixed(3)} vs ${mirrored.width.toFixed(3)}`);
    }
  }

  // Four per sheet: a 2 × 2 block, no overlap, equal gutters.
  const l = [0, 1, 2, 3].map((i) => placementFor('landscape', 1, i, 4));
  check('landscape fills four distinct quadrants',
    new Set(l.map((s) => `${s.x < A4_LONG / 2 ? 'L' : 'R'}${s.y < A4_SHORT / 2 ? 'T' : 'B'}`)).size === 4);
  check('each landscape board is centred in its quadrant',
    l.every((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      return approx(s.x + s.width / 2, col * (A4_LONG / 2) + A4_LONG / 4, 1e-6)
        && approx(s.y + s.height / 2, row * (A4_SHORT / 2) + A4_SHORT / 4, 1e-6);
    }));

  // Two per sheet split along the sheet's longer axis.
  check('two per sheet sit side by side on a landscape sheet',
    approx(placementFor('landscape', 1, 0, 2).y, placementFor('landscape', 1, 1, 2).y, 1e-6)
    && placementFor('landscape', 1, 1, 2).x > placementFor('landscape', 1, 0, 2).x);
  check('two per sheet stack on a portrait sheet',
    approx(placementFor('portrait', 1, 0, 2).x, placementFor('portrait', 1, 1, 2).x, 1e-6)
    && placementFor('portrait', 1, 1, 2).y > placementFor('portrait', 1, 0, 2).y);

  // The folding requirement: fold A4 landscape down the vertical centre line and
  // each A5 half must hold two centred boards.
  for (const aspect of [1, 1.25, 0.8]) {
    const spots = [0, 1, 2, 3].map((i) => placementFor('landscape', aspect, i, 4));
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
  const wide = placementFor('portrait', 10 / 8, 0, 1);
  check('a 10×8 board fits the portrait page', wide.x >= 0 && wide.x + wide.width <= A4_SHORT + 1e-6);
  check('a 10×8 board keeps its aspect', approx(wide.width / wide.height, 10 / 8, 1e-9));

  const fitted = fitIntoSlot(0, 0, 100, 100, 2);
  check('fitIntoSlot letterboxes wide content', approx(fitted.width, 100, 1e-9) && approx(fitted.height, 50, 1e-9));

  check('page counts follow the chosen count per sheet',
    pageCount(1, 1) === 1 && pageCount(24, 1) === 24
    && pageCount(4, 4) === 1 && pageCount(24, 4) === 6 && pageCount(0, 4) === 1
    && pageCount(3, 2) === 2 && pageCount(24, 2) === 12);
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
/* 14. Internationalisation                                             */
/* ------------------------------------------------------------------ */

section('i18n');
{
  const reference = LOCALE_DICTS.en!;
  const referenceKeys = Object.keys(reference);

  // 1. Every shipped locale carries exactly the reference key set.
  for (const [code, dict] of Object.entries(LOCALE_DICTS)) {
    const keys = Object.keys(dict);
    const missing = referenceKeys.filter((key) => !(key in dict));
    const extra = keys.filter((key) => !(key in reference));
    check(`locale ${code} covers every reference key`,
      missing.length === 0, missing.join(', '));
    check(`locale ${code} defines no unknown key`,
      extra.length === 0, extra.join(', '));
  }

  // 2. No empty strings, and no value that is just the key name.
  for (const [code, dict] of Object.entries(LOCALE_DICTS)) {
    const blank = Object.entries(dict)
      .filter(([key, value]) => value.trim() === '' || value === key)
      .map(([key]) => key);
    check(`locale ${code} has no blank or untranslated values`,
      blank.length === 0, blank.join(', '));
  }

  // 3. Placeholders must match the reference, so no locale silently drops a
  //    parameter (which would leave a literal "{total}" on screen).
  for (const [code, dict] of Object.entries(LOCALE_DICTS)) {
    const mismatched = referenceKeys.filter((key) => {
      const a = placeholders(reference[key]!);
      const b = placeholders(dict[key] ?? '');
      return a.join(',') !== b.join(',');
    });
    check(`locale ${code} keeps the reference placeholders`,
      mismatched.length === 0, mismatched.join(', '));
  }

  // 4. Plural forms come in pairs — a lone "_one" is a half-finished key.
  const ones = referenceKeys.filter((key) => key.endsWith('_one'));
  check('every plural key has an _other form',
    ones.every((key) => `${key.slice(0, -4)}_other` in reference),
    ones.filter((key) => !(`${key.slice(0, -4)}_other` in reference)).join(', '));
  check('every _other key has a _one form',
    referenceKeys
      .filter((key) => key.endsWith('_other'))
      .every((key) => `${key.slice(0, -6)}_one` in reference));

  // 5. Every literal key the UI asks for resolves to a real string. This is
  //    what catches a leaked key such as `preview.board` — the failure mode
  //    that renders the key name itself on screen.
  const used = collectLiteralKeys(projectRoot());
  const unresolved = used
    .filter((key) => !resolves(key, reference))
    .sort();
  check('every key used in the UI resolves', unresolved.length === 0, unresolved.join(', '));

  // 6. Dynamically built keys (tier ids, variant values, modes) must all
  //    have their labels and hints.
  const dynamicGroups: string[][] = [
    DIFFICULTY_TIERS.map((tier) => `tier.${tier.id}`),
    DIFFICULTY_TIERS.map((tier) => `tier.${tier.id}_desc`),
    VARIANT_CATALOG.map((def) => `variant.${def.category}`),
    VARIANT_CATALOG.flatMap((def) => def.values.map((value) => `variant.${def.category}_${value}`)),
    ['mode.screen', 'mode.print'],
    ['mode.screen_hint', 'mode.print_hint'],
    ['orientation.portrait', 'orientation.landscape'],
    ['orientation.portrait_hint', 'orientation.landscape_hint'],
  ];
  const missingDynamic = dynamicGroups.flat().filter((key) => !(key in reference));
  check('every dynamic key family is covered', missingDynamic.length === 0, missingDynamic.join(', '));

  // 7. The registry must actually ship what the resources provide.
  check('the registry ships English and Chinese',
    AVAILABLE_LOCALES.includes('en') && AVAILABLE_LOCALES.includes('zh'),
    AVAILABLE_LOCALES.join(', '));
  for (const code of AVAILABLE_LOCALES) {
    check(`locale ${code} has a native name`,
      Boolean(LOCALE_META[code]?.label), code);
  }

  // 8. A string nobody asks for is a string nobody will ever read — and it
  //    is the usual way a removed feature leaves its wording behind.
  const usage = collectKeyUsage(projectRoot());
  const dead = referenceKeys.filter((key) => {
    if (usage.literals.has(key)) return false;
    if (usage.families.some((family) => key.startsWith(family))) return false;
    // A plural pair is used through its base key: `t('x', {count})`.
    const base = key.replace(/_(one|other)$/, '');
    return !usage.literals.has(base);
  });
  check('no locale key is left unused', dead.length === 0, dead.join(', '));
}

/* ------------------------------------------------------------------ */
/* 15. Corrupt saved state                                              */
/* ------------------------------------------------------------------ */

section('Corrupt saved state');
{
  const base = sanitizeSetup(undefined);
  check('an absent setup falls back to a usable default',
    base.count >= MIN_BATCH && base.count <= MAX_BATCH, `${base.count}`);

  const nan = sanitizeSetup({ ...base, count: Number.NaN });
  check('NaN batch size falls back to the default', nan.count === base.count, `${nan.count}`);
  const infinite = sanitizeSetup({ ...base, count: Number.POSITIVE_INFINITY });
  check('infinite batch size falls back to the default', infinite.count === base.count, `${infinite.count}`);
  const stringy = sanitizeSetup({ ...base, count: '7' as unknown as number });
  check('a numeric string is coerced into range', stringy.count === 7, `${stringy.count}`);

  const good = {
    id: 'r1',
    boardId: 'b1',
    tierId: 'intermediate',
    grid: '5x5',
    variants: base.variants,
    durationMs: 4200,
    mistakes: 2,
    completedAt: '2026-11-16T00:00:00.000Z',
  };
  const cleaned = sanitizeResults([
    good,
    { ...good, id: 'bad-duration', durationMs: Number.NaN },
    { ...good, id: 'bad-variants', variants: undefined },
    { ...good, id: 'bad-mistakes', mistakes: -1 },
    'junk',
    null,
  ]);
  check('malformed results are discarded', cleaned.length === 1, `${cleaned.length}`);
  check('a valid result survives intact', cleaned[0]?.id === 'r1' && cleaned[0]?.durationMs === 4200);
  check('non-array results become an empty list',
    sanitizeResults(undefined).length === 0 && sanitizeResults({}).length === 0);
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
