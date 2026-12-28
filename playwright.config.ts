import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: { browserName: "chromium", channel: "chromium", reducedMotion: "reduce" },
  expect: { timeout: 6000 },
});
