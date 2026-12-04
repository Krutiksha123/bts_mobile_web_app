import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests for the main journeys of each role (Stage 8 UAT support).
 * Needs a database seeded with SEED_DEMO=true and a built API (pnpm --filter @bts/api build).
 * Run with: pnpm test:ui
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalTeardown: './e2e/teardown.ts',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'off',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1360, height: 900 },
  },
  webServer: [
    {
      command: 'node apps/api/dist/main.js',
      url: 'http://localhost:3000/api/v1/health',
      reuseExistingServer: !process.env.CI,
      env: { JOBS_ENABLED: 'false', PORT: '3000' },
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @bts/web exec vite --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
