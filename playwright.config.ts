import { defineConfig, devices } from "@playwright/test";

// Dedicated ports so E2E runs never collide with a running dev setup.
const SERVER_PORT = 3199;
const WEB_PORT = 5199;

export default defineConfig({
  testDir: "./e2e",
  timeout: 300_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "corepack pnpm --filter @shengji/server exec tsx src/index.ts",
      env: { PORT: String(SERVER_PORT), HOST: "127.0.0.1", SHENGJI_DEBUG: "1", SHENGJI_FAST: "1", SHENGJI_QUIET: "1" },
      url: `http://127.0.0.1:${SERVER_PORT}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `corepack pnpm --filter @shengji/web exec vite --port ${WEB_PORT} --strictPort`,
      env: { SHENGJI_SERVER_URL: `http://127.0.0.1:${SERVER_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
