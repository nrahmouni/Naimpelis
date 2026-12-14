import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const CACHED_CHROMIUM =
  '/root/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell';

const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (fs.existsSync(CACHED_CHROMIUM) ? CACHED_CHROMIUM : undefined);

const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3112';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    headless: true,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  projects: [
    {
      name: 'mobile-390',
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'desktop-1280',
      use: {
        viewport: { width: 1280, height: 800 },
        hasTouch: false,
        isMobile: false,
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'PORT=3112 NODE_ENV=production DATA_DIR=/tmp/riffan-e2e-data node dist-server/server.mjs',
        url: 'http://127.0.0.1:3112/api/version',
        reuseExistingServer: false,
        timeout: 30_000,
      },
});
