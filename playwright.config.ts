import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const deployedURL = process.env.PRIME50_DEPLOYED_URL
const baseURL = deployedURL || 'http://127.0.0.1:4173'
const localChromium = '/usr/bin/chromium'

export default defineConfig({
  testDir: './e2e',
  // The staged download fixture is served only by a local test server.
  testIgnore: deployedURL ? '**/temporary.spec.ts' : [],
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  use: {
    baseURL,
    actionTimeout: 20_000,
    browserName: 'chromium',
    launchOptions: {
      executablePath: !process.env.CI && existsSync(localChromium) ? localChromium : undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: deployedURL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
        url: baseURL,
        reuseExistingServer: false,
        gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
      },
})
