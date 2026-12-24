import type { Filter, SelectQuery } from '../../../src/data/db.ts'

export type Sql = { text: string; params: unknown[] }

const IDENT = /^[a-z_][a-z0-9_]*$/

export function ident(nombre: string): string {
  if (!IDENT.test(nombre)) throw new Error(`Identificador no válido: ${nombre}`)
  return `"${nombre}"`
}

const tabla = (t: string) => `public.${ident(t)}`

export function valorParam(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString()
  if (v !== null && typeof v === 'object') return JSON.stringify(v)
  return v
}

class Params {
  readonly list: unknown[] = []
  add(v: unknown): string {
    this.list.push(valorParam(v))
    return `$${this.list.length}`
  }
}

function where(f: Filter, p: Params): string {
  const partes: string[] = []
  for (const [col, v] of Object.entries(f.eq ?? {})) {
    partes.push(v === null ? `${ident(col)} is null` : `${ident(col)} = ${p.add(v)}`)
  }
  for (const [col, vs] of Object.entries(f.in ?? {})) {
    partes.push(vs.length === 0 ? 'false' : `${ident(col)} in (${vs.map((v) => p.add(v)).join(', ')})`)
  }
  return partes.length > 0 ? ` where ${partes.join(' and ')}` : ''
}

export function buildSelect(table: string, q: SelectQuery = {}): Sql {
  const p = new Params()
  const columnas = q.columns && q.columns.length > 0 ? q.columns.map(ident).join(', ') : '*'
  let text = `select ${columnas} from ${tabla(table)}${where(q, p)}`
  if (q.order && q.order.length > 0) {
    text += ` order by ${q.order.map(([c, d]) => `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}`).join(', ')}`
  }
  if (q.limit !== undefined) text += ` limit ${p.add(Math.max(0, Math.floor(q.limit)))}`
  return { text, params: p.list }
}

export function buildInsert(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): Sql {
  const lista = Array.isArray(rows) ? rows : [rows]
  const primera = lista[0]
  if (!primera) throw new Error('No hay filas para insertar')
  const columnas = Object.keys(primera)
  if (columnas.length === 0 && lista.length === 1) {
    return { text: `insert into ${tabla(table)} default values returning *`, params: [] }
  }
  for (const r of lista) {
    if (Object.keys(r).length !== columnas.length || !columnas.every((c) => c in r)) {
      throw new Error('Todas las filas deben tener las mismas columnas')
    }
  }
  const p = new Params()
  const valores = lista.map((r) => `(${columnas.map((c) => p.add(r[c])).join(', ')})`).join(', ')
  return {
    text: `insert into ${tabla(table)} (${columnas.map(ident).join(', ')}) values ${valores} returning *`,
    params: p.list,
  }
}

export function buildUpdate(table: string, match: Record<string, unknown>, patch: Record<string, unknown>): Sql {
  const p = new Params()
  const sets = Object.entries(patch).map(([c, v]) => `${ident(c)} = ${p.add(v)}`)
  if (sets.length === 0) throw new Error('No hay cambios para guardar')
  const w = where({ eq: match }, p)
  if (!w) throw new Error('Una actualización necesita al menos un filtro')
  return { text: `update ${tabla(table)} set ${sets.join(', ')}${w} returning *`, params: p.list }
}

export function buildDelete(table: string, match: Record<string, unknown>): Sql {
  const p = new Params()
  const w = where({ eq: match }, p)
  if (!w) throw new Error('Un borrado necesita al menos un filtro')
  return { text: `delete from ${tabla(table)}${w}`, params: p.list }
}

export function buildRpc(fn: string, args: Record<string, unknown> = {}): Sql {
  const p = new Params()
  const lista = Object.entries(args).map(([k, v]) => `${ident(k)} => ${p.add(v)}`)
  return { text: `select public.${ident(fn)}(${lista.join(', ')}) as result`, params: p.list }
}
