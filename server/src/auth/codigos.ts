import type { Consulta } from '../db/base.ts'
import { errorAuth } from '../errores.ts'
import { codigo6, iguales, sha256 } from './cripto.ts'

export type Proposito = 'signup' | 'email_change' | 'recovery'

const MAX_INTENTOS = 5

/** Crea un código (o el token dado) para un propósito y destino. Invalida los anteriores. */
export async function emitirCodigo(q: Consulta, userId: string, proposito: Proposito, destino: string, valor = codigo6()): Promise<string> {
  await q.query('update auth.codes set used_at = now() where purpose = $1 and target = $2 and used_at is null', [proposito, destino])
  await q.query(
    `insert into auth.codes (user_id, purpose, target, code_hash, expires_at) values ($1, $2, $3, $4, now() + interval '1 hour')`,
    [userId, proposito, destino, sha256(valor)],
  )
  return valor
}

/**
 * Valida un código de 6 dígitos. Cada fallo cuenta; al quinto el código deja de servir.
 * Debe correr fuera de una transacción que luego se deshaga, para que los fallos queden contados.
 */
export async function usarCodigo(q: Consulta, proposito: Proposito, destino: string, codigo: string): Promise<{ userId: string }> {
  const [f] = await q.query<{ id: string; user_id: string; code_hash: string; attempts: number; vencido: boolean }>(
    `select id, user_id, code_hash, attempts, expires_at < now() as vencido from auth.codes
      where purpose = $1 and target = $2 and used_at is null order by created_at desc limit 1`,
    [proposito, destino],
  )
  if (!f) throw errorAuth('OTP_INVALID')
  if (f.vencido || f.attempts >= MAX_INTENTOS) throw errorAuth('OTP_EXPIRED')
  if (!iguales(sha256(codigo.trim()), f.code_hash)) {
    await q.query('update auth.codes set attempts = attempts + 1 where id = $1', [f.id])
    throw errorAuth('OTP_INVALID')
  }
  const usado = await q.query('update auth.codes set used_at = now() where id = $1 and used_at is null returning id', [f.id])
  if (usado.length === 0) throw errorAuth('OTP_INVALID')
  return { userId: f.user_id }
}

/** Valida un token largo (enlace de recuperación). Un solo uso. */
export async function usarToken(q: Consulta, proposito: Proposito, token: string): Promise<{ userId: string } | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const [f] = await q.query<{ user_id: string }>(
    `update auth.codes set used_at = now()
      where purpose = $1 and code_hash = $2 and used_at is null and expires_at > now()
      returning user_id`,
    [proposito, sha256(token)],
  )
  return f ? { userId: f.user_id } : null
}
