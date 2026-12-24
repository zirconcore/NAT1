// Desarrollo local (`pnpm dev` lo arranca con node --watch): PGlite en .data/, Buzón dev y
// puerto 8787. Funciona igual en Windows, macOS y Linux, sin Docker ni Postgres instalado.
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
// Variables locales opcionales en .env.local (no se sube a git), por ejemplo DATABASE_URL para usar
// el Postgres instalado en tu equipo en vez de PGlite. Lo que ya venga del entorno manda.
try {
  process.loadEnvFile(`${raiz}.env.local`)
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
}
process.env.NODE_ENV ??= 'development'
process.env.PORT ??= '8787'
process.env.DEV_TOOLS ??= '1'
process.env.APP_URL ??= 'http://localhost:5173'
if (!process.env.DATABASE_URL) {
  process.env.DATA_DIR ??= `${raiz}.data/pglite`
  mkdirSync(process.env.DATA_DIR, { recursive: true })
}

await import('./index.ts')
