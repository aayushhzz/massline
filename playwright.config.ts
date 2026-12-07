import { defineConfig } from "@playwright/test";

// A8: end-to-end browser test. Needs the Vite dev server running (npm run dev).
// No webServer block: Vite's per-project lock refuses a second dev server while one runs.
export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.e2e\.ts/,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5174", viewport: { width: 1280, height: 800 } },
});
