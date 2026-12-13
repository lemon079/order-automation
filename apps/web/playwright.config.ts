import { defineConfig, devices } from '@playwright/test';
import path from 'path';

import dotenv from 'dotenv';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });

export default defineConfig({
  testDir: './tests',
  /* Authenticated specs share one seeded Supabase business row, so serialize workers to prevent DB races. */
  fullyParallel: false,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry once locally, twice on CI. The dev server's first-hit route compiles
   * can occasionally exceed even the generous timeouts below. */
  retries: process.env.CI ? 2 : 1,
  workers: 1,
  /* Next.js dev mode compiles each route on first hit (often 20-40s). Give tests
   * enough headroom to absorb a cold compile plus their own interactions. */
  timeout: 90_000,
  expect: { timeout: 15_000 },
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: 'http://localhost:3000',

    /* Absorb slow dev-server route compiles at the action/navigation level too. */
    actionTimeout: 30_000,
    navigationTimeout: 60_000,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    // Setup project
    { name: 'setup', testMatch: /.*\.setup\.ts/ },

    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Use prepared auth state.
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
    // We can add Firefox/WebKit later if needed
  ],

  webServer: [
    {
      command: 'npm run dev --workspace=@repo/web',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'npm run dev --workspace=@repo/driver',
      url: 'http://localhost:3001',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
