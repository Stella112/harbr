import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // workspace packages ship compiled ESM in dist/
  transpilePackages: ["@harbr/pq", "@harbr/seal", "@harbr/chain", "@harbr/demo"],
};
export default config;
