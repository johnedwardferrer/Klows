import type { NextConfig } from "next";

// cacheComponents is left off on purpose: almost every Klows page reads the
// Supabase auth cookie, and plain dynamic rendering keeps that simple.
// agentRules is off so `next dev` does not write an AGENTS.md; CLAUDE.md is the brief.
const nextConfig: NextConfig = {
  agentRules: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
