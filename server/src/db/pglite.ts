import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { aNumero, INT8, NUMERIC, type Base, type Consulta } from './base.ts'

/**
 * Postgres embebido para desarrollo y pruebas: sin Docker ni instalar nada.
 * Con `dataDir` guarda en disco; sin él, vive en memoria.
 */
export async function abrirPglite(dataDir?: string): Promise<Base> {
  const pg = await PGlite.create({
    ...(dataDir ? { dataDir } : {}),
    extensions: { citext, pgcrypto },
    parsers: { [INT8]: aNumero, [NUMERIC]: aNumero },
  })
  const consulta = (c: Pick<PGlite, 'query' | 'exec'>): Consulta => ({
    async query<T>(text: string, params: readonly unknown[] = []) {
      return (await c.query<T>(text, params as unknown[])).rows
    },
    async exec(text: string) {
      await c.exec(text)
    },
  })
  return {
    ...consulta(pg),
    tx: (fn) => pg.transaction((t) => fn(consulta(t))),
    escuchar: async (canal, cb) => {
      const dejar = await pg.listen(canal, cb)
      return async () => {
        await dejar()
      }
    },
    cerrar: () => pg.close(),
  }
}
