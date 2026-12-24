import { Hono } from 'hono'
import type { SelectQuery } from '../../../src/data/db.ts'
import { comoUsuario } from '../db/como-usuario.ts'
import { buildDelete, buildInsert, buildRpc, buildSelect, buildUpdate, type Sql } from '../db/sql.ts'
import { ErrorApi, errorAuth } from '../errores.ts'
import { cuerpo, texto, type Deps, type Env } from '../tipos.ts'

/** RPC que se pueden llamar sin sesión (el registro pregunta si el nick está libre). */
const RPC_SIN_SESION = new Set(['nick_available'])

const entradaInvalida = () => new ErrorApi(400, 'db', 'P0001', 'INVALID_INPUT')
const esObjeto = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

function consultaSelect(v: unknown): SelectQuery {
  if (v === undefined || v === null) return {}
  if (!esObjeto(v)) throw entradaInvalida()
  const q: SelectQuery = {}
  if (v.eq !== undefined) {
    if (!esObjeto(v.eq)) throw entradaInvalida()
    q.eq = v.eq
  }
  if (v.in !== undefined) {
    if (!esObjeto(v.in) || !Object.values(v.in).every(Array.isArray)) throw entradaInvalida()
    q.in = v.in as Record<string, readonly unknown[]>
  }
  if (v.columns !== undefined) {
    if (!Array.isArray(v.columns) || !v.columns.every((c) => typeof c === 'string')) throw entradaInvalida()
    q.columns = v.columns as string[]
  }
  if (v.order !== undefined) {
    const ok = Array.isArray(v.order) && v.order.every((o) => Array.isArray(o) && typeof o[0] === 'string' && (o[1] === 'asc' || o[1] === 'desc'))
    if (!ok) throw entradaInvalida()
    q.order = v.order as [string, 'asc' | 'desc'][]
  }
  if (v.limit !== undefined) {
    if (typeof v.limit !== 'number' || !Number.isFinite(v.limit)) throw entradaInvalida()
    q.limit = v.limit
  }
  return q
}

function construir(fn: () => Sql): Sql {
  try {
    return fn()
  } catch {
    throw entradaInvalida()
  }
}

/**
 * POST /api/db: select, insert, update, delete y rpc sobre public, con los permisos de la
 * persona (RLS). Los identificadores se validan y los valores siempre van como parámetros.
 */
export function rutasDatos({ base }: Deps) {
  const app = new Hono<Env>()
  app.post('/', async (c) => {
    const o = await cuerpo(c)
    const s = c.get('sesion')
    const usuario = s?.etapa === 'full' ? s.userId : null

    if (o.op === 'rpc') {
      const fn = texto(o, 'fn', 63)
      const args = o.args ?? {}
      if (!esObjeto(args)) throw entradaInvalida()
      if (!usuario && !RPC_SIN_SESION.has(fn)) throw errorAuth('NOT_AUTHENTICATED', 401)
      const sql = construir(() => buildRpc(fn, args))
      const filas = await comoUsuario(base, usuario, (q) => q.query<{ result: unknown }>(sql.text, sql.params))
      return c.json({ data: filas[0]?.result ?? null })
    }

    if (!usuario) throw errorAuth('NOT_AUTHENTICATED', 401)
    const tabla = texto(o, 'table', 63)
    let sql: Sql
    switch (o.op) {
      case 'select':
        sql = construir(() => buildSelect(tabla, consultaSelect(o.query)))
        break
      case 'insert': {
        const filas = o.rows
        const ok = esObjeto(filas) || (Array.isArray(filas) && filas.length > 0 && filas.length <= 500 && filas.every(esObjeto))
        if (!ok) throw entradaInvalida()
        sql = construir(() => buildInsert(tabla, filas as Record<string, unknown> | Record<string, unknown>[]))
        break
      }
      case 'update':
        if (!esObjeto(o.match) || !esObjeto(o.patch)) throw entradaInvalida()
        sql = construir(() => buildUpdate(tabla, o.match as Record<string, unknown>, o.patch as Record<string, unknown>))
        break
      case 'delete':
        if (!esObjeto(o.match)) throw entradaInvalida()
        sql = construir(() => buildDelete(tabla, o.match as Record<string, unknown>))
        break
      default:
        throw entradaInvalida()
    }
    const filas = await comoUsuario(base, usuario, (q) => q.query(sql.text, sql.params))
    return c.json({ data: o.op === 'delete' ? null : filas })
  })
  return app
}
