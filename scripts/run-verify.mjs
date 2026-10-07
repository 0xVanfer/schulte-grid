/**
 * Bundles `scripts/verify.ts` with esbuild and runs it on plain Node.
 *
 * The app itself is a browser build; this runner exists so the pure parts of
 * the engine can be exercised without a browser. Kept separate from `npm run
 * build` so a verification failure never blocks a production bundle silently.
 */

import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outDir = resolve(root, '.verify-out');
const outFile = resolve(outDir, 'verify.mjs');

mkdirSync(outDir, { recursive: true });

try {
  await build({
    entryPoints: [resolve(here, 'verify.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: outFile,
    logLevel: 'warning',
  });

  const child = spawn(process.execPath, [outFile], { stdio: 'inherit' });
  child.on('exit', (code) => {
    rmSync(outDir, { recursive: true, force: true });
    process.exit(code ?? 1);
  });
} catch (err) {
  rmSync(outDir, { recursive: true, force: true });
  console.error(err);
  process.exit(1);
}
