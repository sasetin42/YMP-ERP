import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

export default function nextConfig(phase) {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  // Automatically isolate development compiler output (.next-dev) from
  // production builds (.next), preventing `next build` or `firebase deploy`
  // from wiping active development chunks and causing 404 unstyled pages.
  const distDir = process.env.NEXT_DIST_DIR || (isDev ? '.next-dev' : '.next');

  /** @type {import('next').NextConfig} */
  return {
    distDir,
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
