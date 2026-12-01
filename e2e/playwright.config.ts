import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas de punta a punta contra el backend LOCAL de Supabase (`npx supabase start`, con seed.sql)
 * y la app compilada para Pages (`npm run build:pages` con la URL local). Ver e2e/README.md.
 */
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  outputDir: '../test-results',
  use: {
    baseURL: 'http://localhost:4300/retofit/',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
    { name: 'webkit', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    cwd: '..',
    url: 'http://localhost:4300/retofit/',
    reuseExistingServer: true,
  },
});
