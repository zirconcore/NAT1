import pg from 'pg'
import { aNumero, INT8, NUMERIC, type Base, type Consulta } from './base.ts'

pg.types.setTypeParser(INT8, aNumero)
pg.types.setTypeParser(NUMERIC, aNumero)

const consulta = (c: pg.Pool | pg.PoolClient): Consulta => ({
  async query<T>(text: string, params: readonly unknown[] = []) {
    return (await c.query(text, params as unknown[])).rows as T[]
  },
  async exec(text: string) {
    await c.query(text)
  },
})

/** Postgres real (Railway). Un pool para las peticiones y un cliente aparte para LISTEN. */
export async function abrirPg(urlOriginal: string, opciones: { maxConexiones?: number } = {}): Promise<Base> {
  // Dentro de Railway (red privada) no hay TLS. Si la URL pide sslmode, se cifra sin validar la
  // cadena del certificado del proxy público de Railway.
  const u = new URL(urlOriginal)
  const ssl = /^(require|verify-ca|verify-full|prefer)$/.test(u.searchParams.get('sslmode') ?? '') ? { rejectUnauthorized: false } : undefined
  u.searchParams.delete('sslmode')
  const url = u.toString()
  const pool = new pg.Pool({
    connectionString: url,
    max: opciones.maxConexiones ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(ssl ? { ssl } : {}),
  })
  pool.on('error', (e) => console.error('[pg] error en una conexión inactiva', e.message))
  await pool.query('select 1')

  const oyentes: { cliente: pg.Client | null; cerrado: boolean }[] = []

  return {
    ...consulta(pool),
    async tx(fn) {
      const c = await pool.connect()
      try {
        await c.query('begin')
        const r = await fn(consulta(c))
        await c.query('commit')
        return r
      } catch (e) {
        await c.query('rollback').catch(() => {})
        throw e
      } finally {
        c.release()
      }
    },
    async escuchar(canal, cb) {
      const estado: { cliente: pg.Client | null; cerrado: boolean } = { cliente: null, cerrado: false }
      oyentes.push(estado)
      const conectar = async (reintento: boolean): Promise<void> => {
        if (estado.cerrado) return
        const cliente = new pg.Client({ connectionString: url, ...(ssl ? { ssl } : {}) })
        const reconectar = () => {
          if (estado.cliente !== cliente || estado.cerrado) return
          estado.cliente = null
          cliente.end().catch(() => {})
          setTimeout(() => void conectar(true), 1_000)
        }
        cliente.on('error', (e) => {
          console.error('[pg] se cayó la conexión de LISTEN', e.message)
          reconectar()
        })
        cliente.on('end', reconectar)
        cliente.on('notification', (n) => {
          if (n.channel === canal && n.payload) cb(n.payload)
        })
        try {
          await cliente.connect()
          await cliente.query(`listen ${pg.escapeIdentifier(canal)}`)
          estado.cliente = cliente
          // Mientras estuvo caída se pudieron perder avisos: que todos vuelvan a consultar.
          if (reintento) cb(JSON.stringify({ table: '*', type: 'RESYNC', id: null, mesa: null, user: null }))
        } catch (e) {
          console.error('[pg] no se pudo abrir LISTEN; reintento en 2 s', (e as Error).message)
          cliente.end().catch(() => {})
          setTimeout(() => void conectar(true), 2_000)
        }
      }
      await conectar(false)
      return async () => {
        estado.cerrado = true
        await estado.cliente?.end().catch(() => {})
      }
    },
    async cerrar() {
      for (const o of oyentes) {
        o.cerrado = true
        await o.cliente?.end().catch(() => {})
      }
      await pool.end()
    },
  }
}
