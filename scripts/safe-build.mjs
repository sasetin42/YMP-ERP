/**
 * Safe production build.
 *
 * `next build` writes to `.next`, which is also the directory a running
 * `next dev` server serves from. Building while dev is running leaves the dev
 * server with 404 stylesheets/chunks (unstyled page, no hydration).
 *
 * This script builds into a separate output directory so the dev cache is
 * never touched. The regular `npm run build` remains available for deployment
 * after the dev server is stopped.
 */
import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const distDir = process.env.NEXT_DIST_DIR || '.next-build';

rmSync(distDir, { recursive: true, force: true });
console.log(`[build:safe] Building into ${distDir}; the dev server's .next output is left untouched.`);

const result = spawnSync('npx next build', {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NEXT_DIST_DIR: distDir },
});

process.exit(result.status ?? 1);
