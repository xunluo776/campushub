import { defineConfig, devices } from '@playwright/test';

// Ports used only for E2E runs. The API gets its own port so it never talks to the
// normal dev backend on 3000 (or its real database).
const API_PORT = 3100;
const CLIENT_PORT = 5173;

export default defineConfig({
  testDir: './e2e',
  // All browsers share one E2E database and the tests book the same time slots, so run
  // them one at a time (each test cancels its bookings when it's done).
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // plain list output in CI logs, the HTML report locally
  reporter: process.env.CI ? 'list' : 'html',

  use: {
    // the React dev server, which proxies /api to the E2E API below
    baseURL: `http://localhost:${CLIENT_PORT}`,
    trace: 'on-first-retry',
  },

  // cross-browser: same specs in Chromium, Firefox and WebKit
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],

  // boots both servers before the tests and shuts them down afterwards
  webServer: [
    {
      // Express API on a seeded in-memory MongoDB, see e2e/start-api.ts
      command: 'npx ts-node e2e/start-api.ts',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: { PORT: String(API_PORT) },
      reuseExistingServer: false,
      timeout: 120 * 1000,
    },
    {
      // React (Vite) frontend, pointed at the E2E API instead of the dev one
      command: `npm run dev --prefix client -- --port ${CLIENT_PORT} --strictPort`,
      url: `http://localhost:${CLIENT_PORT}`,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 120 * 1000,
    },
  ],
});
