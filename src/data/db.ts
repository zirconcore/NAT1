export type Filter = { eq?: Record<string, unknown>; in?: Record<string, readonly unknown[]> }
export type SelectQuery = Filter & {
  columns?: readonly string[]
  order?: readonly (readonly [string, 'asc' | 'desc'])[]
  limit?: number
}

/**
 * Aviso de cambio en una tabla. Solo trae el id: quien escucha vuelve a consultar.
 * table '*' (type RESYNC) significa "pudiste perder avisos: vuelve a consultar todo".
 */
export type Change = { table: string; type: 'INSERT' | 'UPDATE' | 'DELETE' | 'RESYNC'; id: string | null }

export interface Db {
  select<T>(table: string, q?: SelectQuery): Promise<T[]>
  insert<T>(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): Promise<T[]>
  update<T>(table: string, match: Record<string, unknown>, patch: Record<string, unknown>): Promise<T[]>
  remove(table: string, match: Record<string, unknown>): Promise<void>
  rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T>
  subscribe(channel: { table: string }, cb: (change: Change) => void): () => void
}

/** Error de la base con su código SQLSTATE (p. ej. 23505, 42501, P0001); con P0001 el mensaje es la clave de negocio. */
export class DbError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'DbError'
    this.code = code
  }
}

/** Error de autenticación con una clave estable que src/lib/errors.ts traduce. */
export class AuthError extends Error {
  readonly code: string
  constructor(code: string, message = code) {
    super(message)
    this.name = 'AuthError'
    this.code = code
  }
}
