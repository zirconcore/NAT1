/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const ruta = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// En desarrollo, /api va a la API local (server/src/dev.ts, puerto 8787). En producción, la
// Pages Function de functions/api/ reenvía /api a Railway: el front siempre usa el mismo origen.
const api = { '/api': { target: process.env.API_URL ?? 'http://localhost:8787', changeOrigin: false } }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [{ find: '@', replacement: ruta('./src') }],
  },
  server: { proxy: api },
  preview: { proxy: api },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    // Las pruebas del servidor levantan Postgres (PGlite) y migran: necesitan más tiempo.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
