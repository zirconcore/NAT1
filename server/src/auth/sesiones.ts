import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Base, Consulta } from '../db/base.ts'
import { sha256, tokenAleatorio } from './cripto.ts'

/** full = puede jugar · mfa = falta el código del autenticador · recovery = vino del enlace. */
export type Etapa = 'full' | 'mfa' | 'recovery'

export type SesionActual = {
  id: string
  userId: string
  email: string
  etapa: Etapa
  /** En recuperación: ya confirmó el código del autenticador. */
  mfaOk: boolean
  tieneTotp: boolean
}

/** Lo que ve el front (src/data/backend.ts → Session). */
export type SesionJson = {
  user: { id: string; email: string }
  mfaPending: boolean
  hasTotp: boolean
  recovery: boolean
}

const MIN = 60
const DURACION_S: Record<Etapa, number> = { full: 30 * 24 * 60 * MIN, mfa: 10 * MIN, recovery: 30 * MIN }

export const aJson = (s: SesionActual | null): SesionJson | null =>
  s
    ? {
        user: { id: s.userId, email: s.email },
        mfaPending: s.etapa === 'mfa' || (s.etapa === 'recovery' && s.tieneTotp && !s.mfaOk),
        hasTotp: s.tieneTotp,
        recovery: s.etapa === 'recovery',
      }
    : null

export const nombreCookie = (segura: boolean) => (segura ? '__Host-grimorio' : 'grimorio_sesion')

export async function crearSesion(q: Consulta, userId: string, etapa: Etapa, userAgent: string | null): Promise<string> {
  const token = tokenAleatorio()
  await q.query(
    `insert into auth.sessions (user_id, token_hash, stage, user_agent, expires_at)
     values ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
    [userId, sha256(token), etapa, userAgent?.slice(0, 300) ?? null, DURACION_S[etapa]],
  )
  return token
}

/** Lee la sesión de la cookie. Las sesiones completas se renuevan, como mucho una vez por hora. */
export async function leerSesion(base: Base, token: string): Promise<SesionActual | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const [f] = await base.query<{
    id: string
    user_id: string
    email: string
    stage: Etapa
    mfa_ok: boolean
    tiene_totp: boolean
    renovar: boolean
  }>(
    `select s.id, s.user_id, u.email, s.stage, s.mfa_ok,
            exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.verified_at is not null) as tiene_totp,
            s.last_seen_at < now() - interval '1 hour' as renovar
       from auth.sessions s join auth.users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  )
  if (!f) return null
  if (f.stage === 'full' && f.renovar) {
    await base.query(
      `update auth.sessions set last_seen_at = now(), expires_at = now() + make_interval(secs => $2) where id = $1`,
      [f.id, DURACION_S.full],
    )
  }
  return { id: f.id, userId: f.user_id, email: f.email, etapa: f.stage, mfaOk: f.mfa_ok, tieneTotp: f.tiene_totp }
}

export function ponerCookie(c: Context, segura: boolean, token: string, etapa: Etapa) {
  setCookie(c, nombreCookie(segura), token, {
    httpOnly: true,
    secure: segura,
    sameSite: 'Lax',
    path: '/',
    maxAge: DURACION_S[etapa],
  })
}

export function quitarCookie(c: Context, segura: boolean) {
  deleteCookie(c, nombreCookie(segura), { path: '/', secure: segura })
}

export const tokenDeCookie = (c: Context, segura: boolean) => getCookie(c, nombreCookie(segura)) ?? null
