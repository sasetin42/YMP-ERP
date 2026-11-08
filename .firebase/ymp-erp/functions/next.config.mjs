// next.config.mjs
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
function nextConfig(phase) {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  const distDir = process.env.NEXT_DIST_DIR || (isDev ? ".next-dev" : ".next");
  return {
    distDir,
    images: {
      unoptimized: true
    },
    webpack: (config, { dev }) => {
      if (dev) {
        config.watchOptions = {
          ...config.watchOptions,
          ignored: [
            "**/.git/**",
            "**/node_modules/**",
            "**/.next/**",
            "**/.next-dev/**",
            "**/.next-build/**",
            "**/.next-emulator/**",
            "**/.agent/**",
            "**/.modified",
            "**/scratch/**",
            "**/*.log",
            "**/*.pid"
          ]
        };
      }
      return config;
    }
  };
}
export {
  nextConfig as default
};
