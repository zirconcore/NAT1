import type { Base, Consulta } from './base.ts'

/**
 * Corre `fn` con los permisos de una persona (rol authenticated) o sin sesión (rol anon).
 * Así las políticas RLS y las RPC deciden qué se puede leer y escribir, igual que antes.
 */
export function comoUsuario<T>(base: Base, userId: string | null, fn: (q: Consulta) => Promise<T>): Promise<T> {
  return base.tx(async (q) => {
    await q.query(
      "select set_config('app.user_id', $1, true), set_config('statement_timeout', '10s', true)",
      [userId ?? ''],
    )
    await q.query(userId ? 'set local role authenticated' : 'set local role anon')
    return fn(q)
  })
}
