import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mode = process.env.D443A_MODE || 'MOCK';
if (!['MOCK', 'CONTROLLED_LIVE'].includes(mode)) throw new Error('D443A_MODE must be MOCK or CONTROLLED_LIVE.');
if (mode === 'CONTROLLED_LIVE' && process.env.D443A_CONTROLLED_LIVE_CONFIRM !== 'I_UNDERSTAND_NO_PHYSICAL_WRITES') {
  throw new Error('CONTROLLED_LIVE is blocked without D443A_CONTROLLED_LIVE_CONFIRM=I_UNDERSTAND_NO_PHYSICAL_WRITES.');
}

export default defineConfig({
  testDir: here,
  testMatch: ['specs/**/*.spec.mjs'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: path.join(here, 'artifacts', 'test-results'),
  reporter: [
    ['line'],
    ['html', { outputFolder: path.join(here, 'artifacts', 'html'), open: 'never' }],
    ['json', { outputFile: path.join(here, 'artifacts', 'results.sanitized.json') }],
  ],
  use: {
    baseURL: mode === 'MOCK' ? 'http://127.0.0.1:43143' : process.env.D443A_ACSM_BASE_URL,
    trace: 'off', screenshot: 'only-on-failure', video: 'off',
    extraHTTPHeaders: { 'x-d443a-mode': mode },
  },
  webServer: mode === 'MOCK' ? {
    command: 'node mock/server.mjs',
    url: 'http://127.0.0.1:43143/health',
    reuseExistingServer: process.env.D443A_REUSE_SERVER === 'true',
    timeout: 15_000,
  } : undefined,
});
