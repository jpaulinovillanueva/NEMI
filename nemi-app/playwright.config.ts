import { defineConfig, devices } from '@playwright/test';

const usePreviewServer = process.env.NEMI_E2E_SERVER === 'preview';
const webServerPort = usePreviewServer ? 4173 : 5173;
const webServerUrl = `http://127.0.0.1:${webServerPort}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'html',
  use: {
    baseURL: webServerUrl,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
  ],
  webServer: {
    command: usePreviewServer
      ? `npm run preview -- --host 127.0.0.1 --port ${webServerPort} --strictPort`
      : 'npm run dev -- --host 127.0.0.1',
    url: webServerUrl,
    reuseExistingServer: usePreviewServer ? false : !process.env.CI,
  },
});
