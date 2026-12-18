// Click-through tests of the real UI on the web build (npm run build:web),
// where web/shim.js stands in for the Go backend with the demo garden.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 20000,
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce',
    // Help cards open by themselves on a first visit; most tests start as
    // someone who has put them all away. e2e/tips tests start fresh.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'tipsSeen', value: 'all' }] }] } },
  webServer: { command: 'python3 -m http.server 4173 --bind 127.0.0.1 -d ../build/web', url: 'http://127.0.0.1:4173', timeout: 180000, reuseExistingServer: !process.env.CI },
});
