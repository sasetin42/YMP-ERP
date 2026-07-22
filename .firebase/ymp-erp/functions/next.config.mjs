// next.config.mjs
var nextConfig = {
  /* config options here */
  images: {
    unoptimized: true
  },
  typescript: {
    ignoreBuildErrors: true
  },
  eslint: {
    ignoreDuringBuilds: true
  },
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          "**/.git/**",
          "**/node_modules/**",
          "**/.next/**",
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
var next_config_default = nextConfig;
export {
  next_config_default as default
};
