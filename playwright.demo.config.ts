import { defineConfig } from '@playwright/test';
import local from './playwright.config';

const SITE = 'http://127.0.0.1:4190/Bulut-Solar-Vision/';

/** Tests the public demo. Build it first with `npm run build:demo`. */
export default defineConfig({
  ...local,
  outputDir: 'test-results/demo',
  use: { baseURL: SITE, viewport: { width: 1920, height: 1080 } },
  webServer: { command: 'npm run preview:demo', url: SITE, reuseExistingServer: false },
  projects: (local.projects ?? []).filter(({ name }) => name === 'chrome').map((project) => ({ ...project, testDir: 'app/tests/demo' })),
});
