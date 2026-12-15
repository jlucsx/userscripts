import { defineConfig } from '@playwright/test';
import type { ScriptOptions } from './instagram-reels/test/support/fixture';

// Headless Chromium only, audio muted: the suite never opens a window and
// never talks to the network (every request is served from local fixtures).
export default defineConfig<ScriptOptions>({
  testDir: 'instagram-reels/test',
  testMatch: '*.spec.ts',
  globalSetup: './instagram-reels/test/support/global-setup.ts',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: 'list',
  timeout: 20_000,
  expect: { timeout: 4_000 },
  use: {
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    serviceWorkers: 'block',
    launchOptions: {
      args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
    },
  },
  projects: [
    {
      name: 'baseline',
      use: { scriptPath: 'instagram-reels/test/baseline/v2.9.0.user.js' },
    },
    {
      name: 'release',
      use: { scriptPath: 'instagram-reels-arrow-key-seek.user.js' },
    },
  ],
});
