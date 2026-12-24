import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  // Los recorridos registran varias cuentas y juegan una partida completa contra la API real.
  timeout: 240_000,
  expect: { timeout: 10_000 },
  use: {
    actionTimeout: 15_000,
    baseURL: 'http://localhost:4173',
    // En local usa el Chrome instalado; en CI, el Chromium que instala Playwright.
    ...(process.env.CI ? {} : { channel: 'chrome' }),
  },
  // El front compilado y la API en un solo puerto, con PGlite en memoria (base nueva en cada corrida).
  webServer: {
    command: 'pnpm exec vite build && node server/src/index.ts',
    url: 'http://localhost:4173/api/salud',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      PORT: '4173',
      SERVE_STATIC: 'dist',
      DEV_TOOLS: '1',
      APP_URL: 'http://localhost:4173',
    },
  },
})
