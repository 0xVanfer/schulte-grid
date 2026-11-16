/**
 * End-to-end print check.
 *
 * The PDF is the product's main artefact, and "the download button didn't error"
 * is not evidence that the file is right. This drives a real Chromium, performs
 * a real client-side export, then opens the resulting bytes and asserts:
 *
 *   - the page count matches the layout (1 per page portrait, 4 per page landscape);
 *   - every page is exactly A4, portrait or landscape as requested;
 *   - pages contain the grid and nothing else — no title, no page number;
 *   - the expected values are really present;
 *   - colour interference survives into the file.
 *
/**
 * Usage:
 *   node scripts/pdf-e2e.mjs --serve --port 4399   # build first, then run
 *   node scripts/pdf-e2e.mjs --port 4325           # against an already-running preview
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

/**
 * Locate a Chromium headless shell. Playwright's cache layout has changed over
 * time and some entries are partially installed, so pick the first build that
 * actually has an executable rather than assuming a version.
 */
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
  // Prefer the newest build by natural sort order.
  return found.sort().pop();
}

const argPort = process.argv.indexOf('--port');
const PORT = argPort > -1 ? Number(process.argv[argPort + 1]) : 4323;
const ORIGIN = `http://localhost:${PORT}`;
/** Start `vite preview` ourselves so this command needs no manual setup. */
const SERVE = process.argv.includes('--serve');

/** Bring up a preview server for the built app, and wait until it answers. */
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

/* ------------------------------------------------------------------ */
/* Minimal CDP client                                                  */
/* ------------------------------------------------------------------ */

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
/* PDF inspection                                                      */
/* ------------------------------------------------------------------ */

function inflateStreams(buf) {
  const out = [];
  const marker = Buffer.from('stream');
  let i = 0;
  while ((i = buf.indexOf(marker, i)) !== -1) {
    // `stream` is followed by CRLF or LF, then the payload, then `endstream`.
    let start = i + marker.length;
    if (buf[start] === 0x0d) start++;
    if (buf[start] === 0x0a) start++;
    const end = buf.indexOf('endstream', start);
    if (end === -1) break;
    const raw = buf.subarray(start, end);
    try {
      out.push(inflateSync(raw).toString('latin1'));
    } catch {
      out.push(raw.toString('latin1'));
    }
    i = end;
  }
  return out.join('\n');
}

/** Strings shown by PDF text operators, in document order. */
function extractShownText(content) {
  const chunks = [];
  const re = /\((?:\\.|[^\\()])*\)\s*Tj/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    chunks.push(m[0].replace(/\s*Tj$/, '').slice(1, -1));
  }
  return chunks;
}

function countPages(buf) {
  const s = buf.toString('latin1');
  const counts = [...s.matchAll(/\/Type\s*\/Page[^s]/g)].length;
  const kids = [...s.matchAll(/\/Count\s+(\d+)/g)].map((x) => Number(x[1]));
  return Math.max(counts, kids.length ? Math.max(...kids) : 0);
}

function mediaBoxes(buf) {
  const s = buf.toString('latin1');
  return [...s.matchAll(/\/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s*\]/g)]
    .map((m) => ({ w: Number(m[3]) - Number(m[1]), h: Number(m[4]) - Number(m[2]) }));
}

/* ------------------------------------------------------------------ */
/* Assertions                                                          */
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

/* ------------------------------------------------------------------ */
/* Scenario definitions                                                */
/* ------------------------------------------------------------------ */

const SCENARIOS = [
  {
    name: 'landscape 2x2, 4 boards',
    setup: {
      tierId: 'advanced', gridRows: 6, gridCols: 6, count: 4, mode: 'print',
      orientation: 'landscape', boardsPerPage: 4, seed: 'e2e-landscape',
      variants: { content: 'numbers', order: 'forward', color: 'none', size: 'none', layout: 'rectangular', density: 'full' },
    },
    expect: { pages: 1, landscape: true, textRequired: true, colorsRequired: false },
  },
  {
    name: 'landscape, 8 boards, strong colour',
    setup: {
      tierId: 'advanced', gridRows: 6, gridCols: 6, count: 8, mode: 'print',
      orientation: 'landscape', boardsPerPage: 4, seed: 'e2e-colour',
      variants: { content: 'numbers', order: 'forward', color: 'strong', size: 'none', layout: 'rectangular', density: 'full' },
    },
    expect: { pages: 2, landscape: true, textRequired: true, colorsRequired: true },
  },
  {
    name: 'portrait 1-up, 3 boards, letters',
    setup: {
      tierId: 'beginner', gridRows: 4, gridCols: 4, count: 3, mode: 'print',
      orientation: 'portrait', boardsPerPage: 1, seed: 'e2e-portrait',
      variants: { content: 'letters', order: 'forward', color: 'none', size: 'none', layout: 'rectangular', density: 'full' },
    },
    expect: { pages: 3, landscape: false, textRequired: true, colorsRequired: false },
  },
  {
    // The count is independent of the orientation: four fit a portrait sheet too.
    name: 'portrait 2x2, 4 boards',
    setup: {
      tierId: 'advanced', gridRows: 6, gridCols: 6, count: 4, mode: 'print',
      orientation: 'portrait', boardsPerPage: 4, seed: 'e2e-portrait-four',
      variants: { content: 'numbers', order: 'forward', color: 'none', size: 'none', layout: 'rectangular', density: 'full' },
    },
    expect: { pages: 1, landscape: false, textRequired: true, colorsRequired: false },
  },
  {
    // Two per sheet, side by side on a landscape sheet.
    name: 'landscape 2-up, 2 boards',
    setup: {
      tierId: 'advanced', gridRows: 6, gridCols: 6, count: 2, mode: 'print',
      orientation: 'landscape', boardsPerPage: 2, seed: 'e2e-landscape-two',
      variants: { content: 'numbers', order: 'forward', color: 'none', size: 'none', layout: 'rectangular', density: 'full' },
    },
    expect: { pages: 1, landscape: true, textRequired: true, colorsRequired: false },
  },
  {
    name: 'expert non-square honeycomb, portrait',
    setup: {
      tierId: 'expert', gridRows: 8, gridCols: 10, count: 2, mode: 'print',
      orientation: 'portrait', boardsPerPage: 1, seed: 'e2e-hex',
      variants: { content: 'letters', order: 'forward', color: 'strong', size: 'strong', layout: 'hexagonal', density: 'full' },
    },
    expect: { pages: 2, landscape: false, textRequired: true, colorsRequired: true },
  },
];

/* ------------------------------------------------------------------ */
/* Run                                                                 */
/* ------------------------------------------------------------------ */

async function run() {
  const profile = mkdtempSync(join(tmpdir(), 'sg-chrome-'));
  const downloadDir = mkdtempSync(join(tmpdir(), 'sg-dl-'));

  const child = spawn(findHeadlessShell(), [
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-sandbox',
    '--disable-gpu',
    '--single-process',
    '--no-first-run',
    '--disable-extensions',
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
  await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);

  await send('Page.enable');
  await send('Runtime.enable');

  try {
    /** Runs one scenario end to end and returns what was drawn. */
    async function runScenario(scenario) {
      const state = {
        results: [],
        lastSetup: { ...scenario.setup },
      };

      // Seed the saved setup before the app boots, so the first render already
      // shows the scenario we want to export.
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `try { localStorage.setItem('schulte-grid:v1', ${JSON.stringify(JSON.stringify(state))}); } catch (e) {}`,
      });

      await send('Page.navigate', { url: ORIGIN });
      await sleep(900);

      const clickResult = await send('Runtime.evaluate', {
        expression: `(() => {
          const btn = document.querySelector('.export__bar .btn--primary');
          if (!btn) return 'NO_BUTTON';
          btn.click();
          return 'CLICKED';
        })()`,
        returnByValue: true,
      });
      check(`[${scenario.name}] download button exists`,
        clickResult.result.value === 'CLICKED', String(clickResult.result.value));

      // Wait for the file to finish landing.
      let file = null;
      for (let i = 0; i < 100; i++) {
        const names = readdirSync(downloadDir).filter((n) => n.endsWith('.pdf'));
        const settled = names.filter((n) => {
          try { return statSync(join(downloadDir, n)).size > 0; } catch { return false; }
        });
        if (settled.length > 0) {
          const name = settled[settled.length - 1];
          const sizeA = statSync(join(downloadDir, name)).size;
          await sleep(250);
          if (statSync(join(downloadDir, name)).size === sizeA) { file = join(downloadDir, name); break; }
        }
        await sleep(200);
      }

      check(`[${scenario.name}] a PDF was produced`, file !== null);
      if (!file) return null;

      const bytes = readFileSync(file);
      const header = bytes.subarray(0, 5).toString('latin1');
      check(`[${scenario.name}] file is a PDF`, header === '%PDF-', header);
      check(`[${scenario.name}] PDF is non-trivial`, bytes.length > 2000, `${bytes.length} bytes`);

      const content = inflateStreams(bytes);
      const pages = countPages(bytes);
      const boxes = mediaBoxes(bytes);

      check(`[${scenario.name}] page count is ${scenario.expect.pages}`, pages === scenario.expect.pages, `${pages}`);
      check(`[${scenario.name}] every page has a MediaBox`, boxes.length > 0, `${boxes.length}`);

      const a4Portrait = boxes.filter((b) => Math.abs(b.w - 595.276) < 1.5 && Math.abs(b.h - 841.89) < 1.5).length;
      const a4Landscape = boxes.filter((b) => Math.abs(b.w - 841.89) < 1.5 && Math.abs(b.h - 595.276) < 1.5).length;
      if (scenario.expect.landscape) {
        check(`[${scenario.name}] all pages are A4 landscape`,
          boxes.length > 0 && a4Landscape === boxes.length, `${a4Landscape}/${boxes.length}`);
      } else {
        check(`[${scenario.name}] all pages are A4 portrait`,
          boxes.length > 0 && a4Portrait === boxes.length, `${a4Portrait}/${boxes.length}`);
      }

      // The print spec: the grid and nothing else.
      const shown = extractShownText(content);
      const allText = shown.join(' ');
      if (process.argv.includes('--dump')) {
        console.log(`\n[${scenario.name}] ${shown.length} text runs`);
        console.log(`  first 40: ${shown.slice(0, 40).join(' ')}`);
        const nonValue = shown.filter((s) => !/^[A-Za-z0-9]+$/.test(s));
        console.log(`  non-value runs: ${nonValue.length}${nonValue.length ? ` -> ${nonValue.slice(0, 10).join(' | ')}` : ''}`);
      }
      check(`[${scenario.name}] no title text on the page`,
        !/schulte|grid|studio|find|level|page\b/i.test(allText), allText.slice(0, 120));
      check(`[${scenario.name}] no page numbers`,
        !/\bpage\s*\d/i.test(allText));

      if (scenario.expect.textRequired) {
        check(`[${scenario.name}] values are present`, shown.length > 0,
          `no text operators; shown=${shown.length}`);
        // "Grid only" means every drawn string is a cell value — no stray words.
        const stray = shown.filter((s) => !/^[A-Za-z0-9]+$/.test(s));
        check(`[${scenario.name}] every drawn string is a cell value`,
          stray.length === 0, stray.slice(0, 5).join(' | '));
      }
      if (scenario.expect.colorsRequired) {
        // rgb colour operators prove interference colour survived into the file.
        const rgbs = [...content.matchAll(/([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/g)].map((m) =>
          `${m[1]},${m[2]},${m[3]}`);
        const distinct = new Set(rgbs);
        check(`[${scenario.name}] interference colour is in the file`, distinct.size >= 4,
          `${distinct.size} distinct colours`);
      }

      // Clean up so the next scenario's file is unambiguous.
      rmSync(file, { force: true });
      return { shown, content };
    }

    for (const scenario of SCENARIOS) {
      await runScenario(scenario);
    }

    // Determinism through the whole real pipeline (spec §7): the same seed must
    // produce the same boards, the same text, in the same order.
    const det = SCENARIOS[0];
    const first = await runScenario({ ...det, name: 'determinism run 1' });
    const second = await runScenario({ ...det, name: 'determinism run 2' });
    check('[determinism] both runs produced output', first !== null && second !== null);
    if (first && second) {
      check('[determinism] same seed draws the same values in the same order',
        first.shown.join('|') === second.shown.join('|'));
      check('[determinism] same seed draws the same colours',
        JSON.stringify([...first.content.matchAll(/([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/g)].map((m) => m[0]))
          === JSON.stringify([...second.content.matchAll(/([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/g)].map((m) => m[0])));
    }
  } finally {
    browser.close();
    child.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
    rmSync(downloadDir, { recursive: true, force: true });
  }
}

console.log('PDF end-to-end check');
const server = SERVE ? await startServer() : null;
await run();
if (server) server.kill('SIGKILL');

console.log('');
for (const f of failures) console.log(`  FAIL  ${f}`);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
