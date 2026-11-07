
/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  // `npm run build:safe` targets a separate directory so a running dev server
  // keeps serving its own .next output.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: {
    unoptimized: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          '**/.git/**',
          '**/node_modules/**',
          '**/.next/**',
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

export default nextConfig;
