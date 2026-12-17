import { defineConfig } from "@playwright/test";

// Fresh in-memory API seeded with the fictional wedding, plus a Vite dev server
// pointed at it. Ports differ from the manual demo (3000/5173) so both can run.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://localhost:5174", viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 },
  webServer: [
    {
      command: "python -m shaadios.devserver --port 3100 --seed ../examples/wedding-400.json --copies e2e-venue,e2e-cancel,e2e-import,e2e-live,e2e-edit",
      cwd: "../backend",
      env: { SHAADIOS_STORE: "memory" },
      url: "http://127.0.0.1:3100/events/winter-wedding-demo",
      reuseExistingServer: false,
    },
    {
      command: "npx vite --port 5174 --strictPort --bypass-lock",
      env: { VITE_API_URL: "http://127.0.0.1:3100" },
      url: "http://localhost:5174",
      reuseExistingServer: false,
    },
  ],
});
