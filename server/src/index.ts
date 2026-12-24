// API de Grimorio. En Railway: `node server/src/index.ts` (Node ≥ 24 corre TypeScript sin compilar).
import { serve } from '@hono/node-server'
import { Limitador } from './auth/limites.ts'
import { crearApp } from './app.ts'
import { ConfigError, leerConfig, type Config } from './config.ts'
import { BuzonDev, correoResend, type Correo } from './correo/correo.ts'
import { abrirBase } from './db/abrir.ts'
import type { Base } from './db/base.ts'
import { explicarErrorDeBase } from './db/errores-conexion.ts'
import { migrar } from './db/migrar.ts'

let config: Config
try {
  config = leerConfig()
} catch (e) {
  if (!(e instanceof ConfigError)) throw e
  console.error(`[api] Configuración incompleta: ${e.message}`)
  process.exit(1)
}
let base: Base
try {
  base = await abrirBase(config)
  const aplicadas = await migrar(base)
  if (aplicadas.length > 0) console.log(`[db] migraciones aplicadas: ${aplicadas.join(', ')}`)
} catch (e) {
  const explicacion = explicarErrorDeBase(e, config.databaseUrl)
  if (!explicacion) throw e
  console.error(`[db] ${explicacion}`)
  process.exit(1)
}

const buzon = config.devTools ? new BuzonDev() : null
const consola: Correo = {
  async enviar(m) {
    console.log(`[correo] para ${m.para} · ${m.asunto}\n${m.texto}`)
  },
}
const correo: Correo = config.resendApiKey ? correoResend(config.resendApiKey, config.emailFrom) : (buzon ?? consola)

const limites = new Limitador({ relajado: config.limitesRelajados })
const api = crearApp({ base, config, correo, buzon, limites })
await api.iniciar()

const servidor = serve({ fetch: api.app.fetch, port: config.puerto, hostname: process.env.HOST ?? '0.0.0.0' }, (info) => {
  const donde = config.servirEstaticos ? 'API y front' : 'API'
  console.log(`[api] ${donde} en http://localhost:${info.port} · base: ${config.databaseUrl ? 'Postgres' : config.dataDir ? `PGlite en ${config.dataDir}` : 'PGlite en memoria'}${config.devTools ? ' · Buzón dev activo' : ''}`)
})

let cerrando = false
async function apagar(senal: string) {
  if (cerrando) return
  cerrando = true
  console.log(`[api] ${senal}: cerrando…`)
  limites.cerrar()
  await api.cerrar()
  await new Promise<void>((ok) => servidor.close(() => ok()))
  await base.cerrar()
  process.exit(0)
}
process.on('SIGTERM', () => void apagar('SIGTERM'))
process.on('SIGINT', () => void apagar('SIGINT'))
