/// <reference types="vitest/config" />
import { defineConfig } from "vite";

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  // maplibre-gl finds its worker script next to its own module URL. Vite's dev pre-bundle moves that
  // module into node_modules/.vite/deps, where the worker file does not exist, so the worker fails to load.
  // Excluding it serves the real dist files, worker included.
  optimizeDeps: { exclude: ["maplibre-gl"] },

  plugins: process.env.VITEST ? [] : [cloudflare()],

  // Nested git worktrees under .claude/ hold other sessions' copies of the source and tests; they must not run here.
  test: { exclude: ["**/node_modules/**", "**/dist/**", "**/.claude/**"] }
});
