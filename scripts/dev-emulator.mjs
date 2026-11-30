import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

const defaultPort = parseInt(process.env.EMULATOR_DEV_PORT || '3005', 10);

function checkPortAvailable(portToTest) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(portToTest);
  });
}

async function findAvailablePort(startPort, maxAttempts = 30) {
  for (let offset = 0; offset <= maxAttempts; offset++) {
    const candidate = startPort + offset;
    const isFree = await checkPortAvailable(candidate);
    if (isFree) {
      return candidate;
    }
  }
  throw new Error(`[dev:emulator] No available ports found starting from ${startPort} (tested ${maxAttempts} ports).`);
}

async function start() {
  const chosenPort = await findAvailablePort(defaultPort);

  if (chosenPort !== defaultPort) {
    console.log(`[dev:emulator] Port ${defaultPort} is currently in use. Automatically switching to available port ${chosenPort}...`);
  }

  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');

  console.log(`[dev:emulator] Starting emulator development server on http://localhost:${chosenPort} (distDir: .next-emulator)...`);

  const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(chosenPort)], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: String(chosenPort),
      NEXT_PUBLIC_FIREBASE_USE_EMULATOR: 'true',
      NEXT_DIST_DIR: '.next-emulator',
    },
  });

  const stop = () => child.kill('SIGINT');
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  child.on('exit', (code) => process.exit(code ?? 0));
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
