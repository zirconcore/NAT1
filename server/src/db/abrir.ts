import type { Config } from '../config.ts'
import type { Base } from './base.ts'

/** Postgres si hay DATABASE_URL; si no, PGlite (en disco con DATA_DIR, o en memoria). */
export async function abrirBase(config: Pick<Config, 'databaseUrl' | 'dataDir'>): Promise<Base> {
  if (config.databaseUrl) {
    const { abrirPg } = await import('./pg.ts')
    return abrirPg(config.databaseUrl)
  }
  const { abrirPglite } = await import('./pglite.ts')
  return abrirPglite(config.dataDir ?? undefined)
}
