// `pnpm dev`: arranca la API (con recarga al editar) y Vite a la vez, en Windows, macOS y Linux.
// La API usa PGlite en .data/ (sin Docker ni Postgres instalado), o tu Postgres si .env.local trae
// DATABASE_URL, y Vite reenvía /api a ella.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const paqueteVite = require.resolve('vite/package.json')
const vite = join(dirname(paqueteVite), require(paqueteVite).bin.vite)

// Si existe .env.local (por ejemplo, con el DATABASE_URL de tu Postgres), editarlo también reinicia la API.
const vigilar = ['--watch-path=server', '--watch-path=db', ...(existsSync('.env.local') ? ['--watch-path=.env.local'] : [])]

const procesos = [
  ['api', [process.execPath, [...vigilar, 'server/src/dev.ts']]],
  ['web', [process.execPath, [vite, ...process.argv.slice(2)]]],
].map(([nombre, [cmd, args]]) => {
  const hijo = spawn(cmd, args, { stdio: ['inherit', 'pipe', 'pipe'], env: process.env })
  const prefijo = nombre === 'api' ? '\x1b[35m[api]\x1b[0m ' : '\x1b[36m[web]\x1b[0m '
  const pasar = (destino) => (trozo) => {
    for (const linea of trozo.toString().split(/\r?\n/)) if (linea) destino.write(`${prefijo}${linea}\n`)
  }
  hijo.stdout.on('data', pasar(process.stdout))
  hijo.stderr.on('data', pasar(process.stderr))
  hijo.on('exit', (codigo) => {
    if (!cerrando) {
      console.error(`${prefijo}terminó (código ${codigo}). Cerrando todo.`)
      cerrar(codigo ?? 1)
    }
  })
  return hijo
})

let cerrando = false
function cerrar(codigo = 0) {
  cerrando = true
  for (const p of procesos) if (p.exitCode === null) p.kill('SIGTERM')
  setTimeout(() => process.exit(codigo), 1500).unref()
}
process.on('SIGINT', () => cerrar(0))
process.on('SIGTERM', () => cerrar(0))
