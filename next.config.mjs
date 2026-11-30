import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

// One id per build, shared by Next (chunk/build manifests) and the service
// worker registration. A new deploy therefore installs a new worker, whose
// activate step drops the previous build's page and RSC caches automatically.
// `NEXT_BUILD_ID` can pin it (CI); otherwise a fresh id is generated per build.
const buildId = process.env.NEXT_BUILD_ID || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export default function nextConfig(phase) {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  // Automatically isolate development compiler output (.next-dev) from
  // production builds (.next), preventing `next build` or `firebase deploy`
  // from wiping active development chunks and causing 404 unstyled pages.
  const distDir = process.env.NEXT_DIST_DIR || (isDev ? '.next-dev' : '.next');

  /** @type {import('next').NextConfig} */
  return {
    distDir,
    generateBuildId: async () => buildId,
    env: {
      NEXT_PUBLIC_BUILD_ID: buildId,
    },
    images: {
      unoptimized: true,
    },
    webpack: (config, { dev }) => {
      if (dev) {
        config.watchOptions = {
          ...config.watchOptions,
          ignored: [
            '**/.git/**',
            '**/node_modules/**',
            '**/.next/**',
            '**/.next-dev/**',
            '**/.next-build/**',
            '**/.next-emulator/**',
            '**/.agent/**',
            '**/.modified',
            '**/scratch/**',
            '**/*.log',
            '**/*.pid',
          ],
        };
      }
      return config;
    },
  };
}
