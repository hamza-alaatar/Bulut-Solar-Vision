import { defineConfig } from '@playwright/test';

/** A different port per run lets independent parts of the suite run side by side. */
const PORT = Number(process.env.E2E_PORT ?? 4183);
/**
 * The browsers already installed on this computer, so nothing extra is downloaded.
 * They use the dedicated graphics card, the target of this project, because several
 * scenes at once are too much for integrated graphics.
 */
const gpu = { args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--force_high_performance_gpu'] };

export default defineConfig({
  testDir: 'app/tests',
  outputDir: `test-results/${PORT}`,
  fullyParallel: true,
  /** Every worker starts its own browser and compiles all shaders from scratch. */
  workers: 2,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1920, height: 1080 } },
  webServer: { command: `node tools/serve.mjs ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: false },
  projects: [
    { name: 'chrome', testDir: 'app/tests/e2e', use: { channel: 'chrome', launchOptions: gpu } },
    { name: 'msedge', testDir: 'app/tests/e2e', testMatch: /(smoke|farm|presentation)\.spec\.ts/, use: { channel: 'msedge', launchOptions: gpu } },
    { name: 'visual', testDir: 'app/tests/visual', use: { channel: 'chrome', launchOptions: gpu } },
  ],
});
