import { defineConfig } from '@playwright/test';
const externalURL = process.env.CABIN_TEST_URL;
export default defineConfig({
  testDir: './tests/browser', timeout: 60000, workers: 1,
  use: {
    baseURL: externalURL || 'http://127.0.0.1:4173', viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--enable-unsafe-webgpu'] },
  },
  webServer: externalURL ? undefined : { command: 'npm run dev', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 60000 },
});
