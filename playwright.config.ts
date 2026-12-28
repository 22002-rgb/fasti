import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173', timezoneId: 'Europe/Rome', locale: 'en-GB' },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
    { name: 'phone', use: { ...devices['Galaxy S24'] } },
  ],
  webServer: {
    // A fresh server database each run, in the ignored .wrangler folder.
    command:
      'npm run build && rm -rf .wrangler/e2e && npx wrangler dev --port 4173 --persist-to .wrangler/e2e --var TEST_PUSH:http://localhost:4599',
    url: 'http://localhost:4173',
    // REUSE=1 lets several runs share one server that is already up.
    reuseExistingServer: !!process.env.REUSE,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
})
