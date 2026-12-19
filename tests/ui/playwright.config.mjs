// UI checks: does each page work and look right? Runs on the performance build (`pnpm build:perf`),
// which needs no server and makes no outside request; see docs/ui-checks.md.
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const PORT = 4173;
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: '.',
  // One folder per screen size and spec file, without the OS suffix Playwright adds by default:
  // the committed screenshots are all made on CI's Linux runner (docs/ui-checks.md).
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{testFileName}/{arg}{ext}',
  outputDir: `${repoRoot}/test-results`,
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI
    ? [
        ['list'],
        ['github'],
        ['html', { open: 'never', outputFolder: `${repoRoot}/playwright-report` }],
      ]
    : [['list']],
  // On CI a missing screenshot is a failure, not a new baseline; the update-screenshots label
  // makes them (.github/workflows/ui.yml).
  updateSnapshots: CI ? 'none' : 'missing',
  expect: {
    // Anti-aliasing varies by a few pixels between runs; a real change moves far more.
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.001,
      animations: 'disabled',
      caret: 'hide',
      stylePath: `${repoRoot}/tests/ui/screenshot.css`,
    },
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    browserName: 'chromium',
    locale: 'en-US',
    timezoneId: 'America/New_York',
    colorScheme: 'light',
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      // Nothing outside this machine, as in the performance tests: web fonts fall back to the
      // runner's own, and card images come from a stand-in (test.mjs).
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    },
  },
  projects: [
    // The performance tests' slow-phone screen, and a laptop.
    {
      name: 'phone',
      use: { viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true },
    },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `node tests/ui/serve.mjs dist-perf ${PORT}`,
    cwd: repoRoot,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !CI,
  },
});
