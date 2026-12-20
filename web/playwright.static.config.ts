import { defineConfig } from "@playwright/test";

// These scenarios create fictional weddings in fresh browser profiles.
export default defineConfig({
  testDir: "e2e",
  outputDir: "../.local/static-test-results",
  testMatch: /(?:arrivals|handoff|rehearsal|seat-pass|manual|studio)\.spec\.ts$/,
  workers: 1,
  timeout: 90_000,
  expect: {timeout: 20_000},
  use: {
    baseURL: process.env.SHAADIOS_PREVIEW || "http://localhost:5191/ShaadiOS/",
    viewport: {width: 1440, height: 960},
    reducedMotion: "reduce",
  },
});
