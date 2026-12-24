import type { Context } from 'hono'
import type { SesionActual } from './auth/sesiones.ts'
import type { Limitador } from './auth/limites.ts'
import type { Config } from './config.ts'
import type { BuzonDev, Correo } from './correo/correo.ts'
import type { Base } from './db/base.ts'
import { errorAuth } from './errores.ts'

export type Variables = { sesion: SesionActual | null; ip: string }
export type Env = { Variables: Variables }
export type Ctx = Context<Env>

export type Deps = {
  base: Base
  config: Config
  correo: Correo
  /** Solo con DEV_TOOLS: el mismo buzón que recibe los correos. */
  buzon: BuzonDev | null
  limites: Limitador
}

/** Cuerpo JSON como objeto; INVALID_INPUT si no lo es. */
export async function cuerpo(c: Ctx): Promise<Record<string, unknown>> {
  try {
    const v: unknown = await c.req.json()
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  } catch {
    /* cae abajo */
  }
  throw errorAuth('INVALID_INPUT')
}

/** Texto obligatorio, recortado, con largo máximo. */
export function texto(o: Record<string, unknown>, campo: string, max = 200): string {
  const v = o[campo]
  if (typeof v !== 'string' || v.trim() === '' || v.length > max) throw errorAuth('INVALID_INPUT')
  return v.trim()
}

export const textoOpcional = (o: Record<string, unknown>, campo: string, max = 200): string | null =>
  o[campo] === undefined || o[campo] === null || o[campo] === '' ? null : texto(o, campo, max)

/** La sesión debe estar completa (puede jugar). */
export function sesionCompleta(c: Ctx): SesionActual {
  const s = c.get('sesion')
  if (!s || s.etapa !== 'full') throw errorAuth('NOT_AUTHENTICATED', 401)
  return s
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const normalizarCorreo = (s: string) => s.trim().toLowerCase()
