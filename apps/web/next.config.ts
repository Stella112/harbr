import type { NextConfig } from "next";
import { resolve } from "node:path";

const config: NextConfig = {
  reactStrictMode: true,
  // workspace packages ship compiled ESM in dist/
  transpilePackages: ["@harbr/pq", "@harbr/seal", "@harbr/chain", "@harbr/demo"],
  // pnpm workspace: `next` resolves through the repo-root node_modules, so Turbopack's root is the repo root
  // (needed for `next build` on the VPS; https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopack#root-directory)
  turbopack: { root: resolve(process.cwd(), "../..") },
};
export default config;
