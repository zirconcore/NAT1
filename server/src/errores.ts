/**
 * Error que la API devuelve como JSON: { error: { kind, code, message } }.
 * kind 'auth' → el front lanza AuthError; kind 'db' → DbError (con SQLSTATE o la clave de negocio).
 */
export class ErrorApi extends Error {
  readonly status: number
  readonly kind: 'auth' | 'db'
  readonly code: string
  constructor(status: number, kind: 'auth' | 'db', code: string, message = code) {
    super(message)
    this.name = 'ErrorApi'
    this.status = status
    this.kind = kind
    this.code = code
  }
}

export const errorAuth = (code: string, status = 400) => new ErrorApi(status, 'auth', code)

/** Traduce un error de Postgres al estado HTTP y al cuerpo que entiende el front. */
export function deErrorPg(e: unknown): ErrorApi | null {
  const err = e as { code?: unknown; message?: unknown }
  if (typeof err?.code !== 'string' || !/^[0-9A-Z]{5}$/.test(err.code)) return null
  const code = err.code
  const message = typeof err.message === 'string' ? err.message : code
  const status = code === 'P0001' ? 400 : code === '42501' ? 403 : code === '23505' ? 409 : code === '57014' ? 503 : 400
  return new ErrorApi(status, 'db', code, message)
}
