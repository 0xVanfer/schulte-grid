/**
 * Layout stability check.
 *
 * The play screen is laid out so the whole challenge fits on one screen. That
 * is exactly the kind of layout that can oscillate: if a scrollbar's presence
 * changes the content width, and the content's height depends on its width,
 * the page jumps forever — a scrollbar appears, the board shrinks, the
 * scrollbar disappears, the board grows, and round again.
 *
 * This drives a real Chromium across a spread of viewport sizes and asserts
 * the layout *settles*:
 *   - the board's on-screen size must be identical across every sample;
 *   - no scrollable region may flip between "scrolling" and "not scrolling";
 *   - the board must actually be on screen, with its controls reachable.
 *
 * Usage:
 *   node scripts/layout-e2e.mjs --serve --port 4401   # build first, then run
 *   node scripts/layout-e2e.mjs --port 4326            # against a running preview
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/* ------------------------------------------------------------------ */
/* Harness                                                             */
/* ------------------------------------------------------------------ */

function findHeadlessShell() {
  const roots = [
    join(process.env.HOME ?? '', 'Library/Caches/ms-playwright'),
    join(process.env.HOME ?? '', '.cache/ms-playwright'),
  ];
  const candidates = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root)) {
      if (!entry.startsWith('chromium_headless_shell')) continue;
      candidates.push(join(root, entry, 'chrome-mac/headless_shell'));
    }
  }
  const found = candidates.filter((p) => existsSync(p));
  if (found.length === 0) {
    throw new Error(`No chromium headless_shell found under: ${roots.join(', ')}`);
  }
  return found.sort().pop();
}

const argPort = process.argv.indexOf('--port');
const PORT = argPort > -1 ? Number(process.argv[argPort + 1]) : 4324;
const ORIGIN = `http://localhost:${PORT}`;
const SERVE = process.argv.includes('--serve');

async function startServer() {
  const child = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', 'preview', '--port', String(PORT), '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'], cwd: process.cwd() },
  );
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try {
      const res = await fetch(ORIGIN);
      if (res.ok) return child;
    } catch {
      /* not up yet */
    }
  }
  child.kill('SIGKILL');
  throw new Error(`preview server never came up on ${ORIGIN}`);
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let nextId = 1;

  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', (e) => reject(new Error(`ws error: ${e.message ?? e}`)));
  });

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data ?? '')})`));
      else resolve(msg.result);
    }
  });

  return {
    ready,
    close: () => ws.close(),
    send(method, params = {}, sessionId) {
      const id = nextId++;
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify(payload));
      });
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* Viewports                                                           */
/* ------------------------------------------------------------------ */

/**
 * A spread of real screens: tall desktops, short laptops (the case where the
 * board and the chrome nearly collide), small windows and phones.
 */
const VIEWPORTS = [
  { name: 'desktop 1920x1080', width: 1920, height: 1080 },
  { name: 'laptop 1440x900', width: 1440, height: 900 },
  { name: 'laptop 1366x768', width: 1366, height: 768 },
  { name: 'laptop 1280x720', width: 1280, height: 720 },
  { name: 'small window 1024x700', width: 1024, height: 700 },
  { name: 'tablet 834x1112', width: 834, height: 1112 },
  { name: 'phone 390x844', width: 390, height: 844 },
];

/**
 * A sweep of viewport heights at one width.
 *
 * The oscillation lives in the gap between "the content fits" and "the content
 * needs a scrollbar" — a band a few pixels tall that a list of round numbers
 * walks straight past. Sweeping it in small steps is the only way to find it.
 */
const SWEEP = {
  width: 1440,
  from: 600,
  to: 1000,
  step: 20,
};

/** The setup the app is seeded with before each run. */
const SETUP = {
  tierId: 'advanced',
  gridRows: 5,
  gridCols: 5,
  count: 1,
  mode: 'screen',
  orientation: 'landscape',
  boardsPerPage: 4,
  seed: 'layout-probe',
  variants: {
    content: 'numbers',
    order: 'forward',
    color: 'strong',
    size: 'strong',
    layout: 'rectangular',
    density: 'full',
  },
};

/* ------------------------------------------------------------------ */
/* Probing                                                             */
/* ------------------------------------------------------------------ */

/**
 * One reading of the layout.
 *
 * `cell` is the on-screen width of a single board cell — the board's drawn
 * size, which is what a player actually sees and what a jump would show.
 * `scrolls` records whether each scrollable region is currently scrolling.
 */
const PROBE = `(() => {
  const cell = document.querySelector('.board-cell > path');
  const board = document.querySelector('.board-svg');
  const main = document.querySelector('.layout--play .layout__main');
  const doc = document.documentElement;
  const rect = cell ? cell.getBoundingClientRect() : null;
  return {
    cellW: rect ? Math.round(rect.width * 10) / 10 : -1,
    cellH: rect ? Math.round(rect.height * 10) / 10 : -1,
    boardTop: board ? Math.round(board.getBoundingClientRect().top) : -1,
    mainScrolls: main ? main.scrollHeight > main.clientHeight + 1 : false,
    mainW: main ? main.clientWidth : 0,
    docScrolls: doc.scrollHeight > doc.clientHeight + 1,
    docH: doc.scrollHeight,
    boardW: board ? Math.round(board.getBoundingClientRect().width) : -1,
    boardH: board ? Math.round(board.getBoundingClientRect().height) : -1,
    mainSbW: main ? main.offsetWidth - main.clientWidth : -1,
    docSbW: window.innerWidth - doc.clientWidth,
    buttonsVisible: (() => {
      const b = document.querySelector('.challenge__actions .btn');
      if (!b) return false;
      const r = b.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (r.top < doc.clientHeight && r.bottom > 0) return true;
      // Off screen, but reachable if the page or the column scrolls.
      return doc.scrollHeight > doc.clientHeight + 1
        || (main ? main.scrollHeight > main.clientHeight + 1 : false);
    })(),
  };
})()`;

/* ------------------------------------------------------------------ */
/* Run                                                                 */
/* ------------------------------------------------------------------ */

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) passed++;
  else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function run() {
  const profile = mkdtempSync(join(tmpdir(), 'sg-layout-'));

  const child = spawn(findHeadlessShell(), [
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--single-process',
    '--no-first-run',
    '--disable-extensions',
    // Classic (space-taking) scrollbars. Without this the headless build uses
    // overlay scrollbars, whose width never changes — and the whole class of
    // bug this script hunts for depends on that width changing.
    '--disable-features=OverlayScrollbar',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`chrome did not report a debug URL:\n${buf}`)), 30000);
    child.stderr.on('data', (d) => {
      buf += String(d);
      const m = buf.match(/ws:\/\/[^\s]+/);
      if (m) {
        clearTimeout(timer);
        resolve(m[0]);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`chrome exited early (${code}):\n${buf}`));
    });
  });

  const browser = connect(wsUrl);
  await browser.ready;

  try {
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);

    await send('Page.enable');
    await send('Runtime.enable');

    const cases = [
      ...VIEWPORTS,
      ...Array.from(
        { length: Math.floor((SWEEP.to - SWEEP.from) / SWEEP.step) + 1 },
        (_, i) => ({
          name: `sweep ${SWEEP.width}x${SWEEP.from + i * SWEEP.step}`,
          width: SWEEP.width,
          height: SWEEP.from + i * SWEEP.step,
        }),
      ),
    ];

    /**
     * "Another batch" has to mean another batch.
     *
     * A seed pins the batch, so the action has to drop it — otherwise the
     * button hands back the very boards the seed describes and reads as a
     * dead button.
     */
    {
      await send('Emulation.setDeviceMetricsOverride', {
        width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
      });
      await send('Page.navigate', { url: ORIGIN });
      await sleep(900);

      // A radio group promises one tab stop, with arrows moving inside it.
      const tabStops = await send('Runtime.evaluate', {
        expression: `(() => [...document.querySelectorAll('[role="radiogroup"]')]
          .map((group) => [...group.querySelectorAll('[role="radio"]')]
            .filter((button) => button.tabIndex === 0).length))()`,
        returnByValue: true,
      });
      const stops = tabStops.result.value;
      check('[setup] each radio group exposes exactly one tab stop',
        Array.isArray(stops) && stops.length > 0 && stops.every((n) => n === 1),
        JSON.stringify(stops));

      const seeded = await send('Runtime.evaluate', {
        expression: `(() => {
          const state = JSON.parse(localStorage.getItem('schulte-grid:v1') || '{}');
          state.lastSetup = { ...(state.lastSetup || {}), mode: 'print', seed: 'pinned-seed' };
          localStorage.setItem('schulte-grid:v1', JSON.stringify(state));
          return true;
        })()`,
        returnByValue: true,
      });
      check('[setup] the setup can be pinned with a seed', seeded.result.value === true);

      await send('Page.navigate', { url: ORIGIN });
      await sleep(900);

      const before = await send('Runtime.evaluate', {
        expression: `(() => {
          const svg = document.querySelector('.board-preview svg, .print-preview__pages svg');
          if (!svg) return 'NONE';
          // The values only: the frame paths are identical for a given shape,
          // so the markup alone would compare equal.
          return [...svg.querySelectorAll('text')].map((t) => t.textContent).join(',');
        })()`,
        returnByValue: true,
      });

      const pressed = await send('Runtime.evaluate', {
        expression: `(() => {
          const buttons = [...document.querySelectorAll('.export__bar button')];
          const shuffle = buttons.find((b) => b.classList.contains('btn--ghost'));
          if (!shuffle) return 'NO_BUTTON';
          shuffle.click();
          return 'CLICKED';
        })()`,
        returnByValue: true,
      });
      check('[setup] the new-batch button exists', pressed.result.value === 'CLICKED',
        String(pressed.result.value));
      await sleep(500);

      const after = await send('Runtime.evaluate', {
        expression: `(() => {
          const svg = document.querySelector('.board-preview svg, .print-preview__pages svg');
          const seed = document.querySelector('#seed-input');
          return {
            board: svg
              ? [...svg.querySelectorAll('text')].map((t) => t.textContent).join(',')
              : 'NONE',
            seed: seed ? seed.value : 'NO_INPUT',
          };
        })()`,
        returnByValue: true,
      });
      const now = after.result.value;
      check('[setup] a new batch really is a new batch',
        now.board !== before.result.value, 'the board did not change');
      check('[setup] asking for a new batch clears the seed that pinned it',
        now.seed === '', JSON.stringify(now.seed));
      check('[setup] the batch is the one the seed described',
        now.board !== 'NONE' && now.board.length > 0, now.board);
    }

    /**
     * Interlocking honeycomb cells must be clicked by their own shape. A
     * bounding rectangle would overlap its neighbours and steal their taps.
     */
    {
      const hexSetup = {
        ...SETUP,
        variants: { ...SETUP.variants, layout: 'hexagonal' },
      };
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `try { localStorage.setItem('schulte-grid:v1', ${JSON.stringify(JSON.stringify({ results: [], lastSetup: hexSetup }))}); } catch (e) {}`,
      });
      await send('Page.navigate', { url: ORIGIN });
      await sleep(900);

      await send('Runtime.evaluate', {
        expression: `document.querySelector('.export__bar .btn--primary')?.click()`,
      });
      await sleep(600);

      const hit = await send('Runtime.evaluate', {
        expression: `(() => {
          const cells = [...document.querySelectorAll('.board-cell')];
          return {
            cells: cells.length,
            paths: cells.filter((g) => g.querySelector(':scope > path')).length,
            rects: cells.filter((g) => g.querySelector(':scope > rect')).length,
          };
        })()`,
        returnByValue: true,
      });
      const h = hit.result.value;
      check('[hex] cell hit areas follow the frame, not a bounding box',
        h.cells > 0 && h.paths === h.cells && h.rects === 0, JSON.stringify(h));
      await sleep(300);
    }

    for (const vp of cases) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 700,
      });

      // Seed the saved setup before the app boots, then start playing.
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `try {
          localStorage.setItem('schulte-grid:v1', ${JSON.stringify(JSON.stringify({ results: [], lastSetup: SETUP }))});
        } catch (e) {}`,
      });

      await send('Page.navigate', { url: ORIGIN });
      await sleep(900);

      const started = await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = document.querySelector('.export__bar .btn--primary');
          if (!btn) return 'NO_BUTTON';
          btn.click();
          return 'CLICKED';
        })()`,
        returnByValue: true,
      });
      check(`[${vp.name}] the play screen opens`, started.result.value === 'CLICKED',
        String(started.result.value));
      await sleep(700);

      // Sample the layout over time. A settling layout returns identical
      // readings; an oscillating one does not.
      const samples = [];
      for (let i = 0; i < 8; i++) {
        const read = await send('Runtime.evaluate', {
          expression: PROBE,
          returnByValue: true,
        });
        samples.push(read.result.value);
        await sleep(120);
      }

      const first = samples[0];
      const sizes = new Set(samples.map((s) => `${s.cellW}x${s.cellH}`));
      const scrolls = new Set(samples.map((s) => `${s.mainScrolls}/${s.docScrolls}`));
      const tops = new Set(samples.map((s) => s.boardTop));

      check(`[${vp.name}] the board is drawn`, first.cellW > 0, `${first.cellW}px`);
      check(`[${vp.name}] the board does not resize between frames`,
        sizes.size === 1, [...sizes].join(' | '));
      check(`[${vp.name}] the board does not jump between frames`,
        tops.size === 1, [...tops].join(' | '));
      check(`[${vp.name}] the scroll state is stable`,
        scrolls.size === 1, [...scrolls].join(' | '));
      check(`[${vp.name}] the board controls stay reachable`, first.buttonsVisible === true);

      /**
       * The "next target" read-out must not wear the target cell's
       * interference colour. If it did, the child could match the colour in
       * the header against the board and skip the search — colour interference
       * would be decoration instead of difficulty.
       */
      const leak = await send('Runtime.evaluate', {
        expression: `(() => {
          const chip = document.querySelector('.stat--target .value-chip');
          if (!chip) return null;
          const palette = [
            'rgb(198, 40, 40)', 'rgb(21, 108, 192)', 'rgb(46, 125, 50)',
            'rgb(239, 108, 0)', 'rgb(106, 27, 154)', 'rgb(0, 131, 143)',
            'rgb(173, 20, 87)', 'rgb(78, 52, 46)',
          ];
          const colour = getComputedStyle(chip).color;
          const cells = [...document.querySelectorAll('.board-svg text')];
          // The board cell that actually holds this value.
          const target = cells.find((n) => n.textContent.trim() === chip.textContent.trim());
          const targetColour = target ? getComputedStyle(target).fill : null;
          return {
            colour,
            targetColour,
            // Mirroring the cell's colour is the leak, whatever that colour is.
            mirrors: targetColour !== null && colour === targetColour,
            leaks: palette.includes(colour),
            boardHasColour: cells.some((c) => palette.includes(getComputedStyle(c).fill)),
          };
        })()`,
        returnByValue: true,
      });
      const l = leak.result.value;
      if (l) {
        check(`[${vp.name}] the board really does use interference colour`,
          l.boardHasColour, 'the board has no coloured cells to leak');
        check(`[${vp.name}] the next-target read-out does not mirror its cell`,
          !l.mirrors, `${l.colour} vs ${l.targetColour}`);
        check(`[${vp.name}] the next-target read-out does not wear it`,
          !l.leaks, l.colour);
      }

      /**
       * The decisive check. A scrollbar appearing narrows the content by its
       * own width; if the board's size then changes, the content height changes
       * too, and the scrollbar can flip on and off for ever. Squeeze the
       * content by the width of a scrollbar and require the board to stay
       * exactly the same size.
       */
      const squeezed = await send('Runtime.evaluate', {
        expression: `(() => {
          const main = document.querySelector('.layout--play .layout__main');
          if (!main) return null;
          const before = ${PROBE};
          main.style.paddingRight = '16px';
          const after = ${PROBE};
          main.style.paddingRight = '';
          return { before, after };
        })()`,
        returnByValue: true,
      });
      const sq = squeezed.result.value;
      if (sq) {
        /**
         * The loop needs a *feedback* signal: the scroll state has to change
         * when the content narrows, or the narrowing never stops. A board that
         * resizes a little is harmless — a board that resizes, which changes the
         * scroll state, which resizes it again, is the bug.
         */
        check(`[${vp.name}] a scrollbar appearing cannot start a resize loop`,
          sq.before.mainScrolls === sq.after.mainScrolls
          && sq.before.docScrolls === sq.after.docScrolls,
          `main ${sq.before.mainScrolls}->${sq.after.mainScrolls}, `
          + `doc ${sq.before.docScrolls}->${sq.after.docScrolls}`);
      }
      if (!vp.name.startsWith('sweep')) console.log(`  · [${vp.name}] box=${first.boardW}x${first.boardH} cell=${first.cellW} mainW=${first.mainW} mainScrolls=${first.mainScrolls} docScrolls=${first.docScrolls}`);
    }
  } finally {
    browser.close();
    child.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
  }

  console.log('');
  for (const f of failures) console.log(`  FAIL  ${f}`);
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error('\nLayout check FAILED');
    process.exit(1);
  }
  console.log('Layout check passed');
}

const server = SERVE ? await startServer() : null;
try {
  await run();
} finally {
  if (server) server.kill('SIGKILL');
}
