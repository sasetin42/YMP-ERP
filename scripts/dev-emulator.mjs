import path from 'node:path';
import { spawn } from 'node:child_process';

const port = process.env.EMULATOR_DEV_PORT || '3005';
// Run Next's own entry point with the current Node binary. This avoids
// Windows' npx.cmd spawn issues and keeps the process tree simple.
const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');

const child = spawn(process.execPath, [nextBin, 'dev', '-p', port], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_FIREBASE_USE_EMULATOR: 'true',
    // Keep this server's compiler output away from the normal .next directory.
    NEXT_DIST_DIR: '.next-emulator',
  },
});

const stop = () => child.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

child.on('exit', (code) => process.exit(code ?? 0));
