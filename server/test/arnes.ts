import { randomUUID } from 'node:crypto'
import * as OTPAuth from 'otpauth'
import pg from 'pg'
import type { Hono } from 'hono'
import { crearApp } from '../src/app.ts'
import { Limitador } from '../src/auth/limites.ts'
import { leerConfig } from '../src/config.ts'
import { BuzonDev } from '../src/correo/correo.ts'
import type { Base } from '../src/db/base.ts'
import { migrar } from '../src/db/migrar.ts'
import { abrirPg } from '../src/db/pg.ts'
import { abrirPglite } from '../src/db/pglite.ts'
import type { Backend } from '../../src/data/backend.ts'
import { createHttpBackend } from '../../src/data/http/backend-http.ts'
import type { Env } from '../src/tipos.ts'

export type Arnes = Awaited<ReturnType<typeof crearArnes>>

/**
 * Base nueva para cada archivo de pruebas: PGlite en memoria o, con TEST_DATABASE_URL (en CI),
 * una base recién creada en un Postgres de verdad que se borra al terminar.
 */
async function baseDePrueba(): Promise<{ base: Base; limpiar: () => Promise<void> }> {
  const url = process.env.TEST_DATABASE_URL
  if (!url) return { base: await abrirPglite(), limpiar: async () => {} }
  const nombre = `grimorio_prueba_${randomUUID().replaceAll('-', '').slice(0, 12)}`
  const admin = async (sql: string) => {
    const c = new pg.Client({ connectionString: url })
    await c.connect()
    try {
      await c.query(sql)
    } finally {
      await c.end()
    }
  }
  await admin(`create database ${nombre}`)
  const u = new URL(url)
  u.pathname = `/${nombre}`
  return { base: await abrirPg(u.toString(), { maxConexiones: 5 }), limpiar: () => admin(`drop database if exists ${nombre} with (force)`) }
}

/** API completa sobre una base nueva, como la de producción pero sin red. */
export async function crearArnes(opciones: { limitesReales?: boolean; env?: Record<string, string> } = {}) {
  const { base, limpiar } = await baseDePrueba()
  await migrar(base)
  const buzon = new BuzonDev()
  const config = leerConfig({ DEV_TOOLS: '1', APP_URL: 'http://localhost:5173', ...opciones.env })
  const limites = new Limitador({ relajado: !opciones.limitesReales })
  const api = crearApp({ base, config, correo: buzon, buzon, limites }, { latidoMs: 100 })
  await api.iniciar()
  return {
    base,
    buzon,
    app: api.app,
    hub: api.hub,
    /** Un navegador nuevo: el adaptador HTTP del front con su propia cookie. */
    cliente: () => createHttpBackend({ fetch: fetchConCookies(api.app), alReiniciar: () => {} }),
    async cerrar() {
      limites.cerrar()
      await api.cerrar()
      await base.cerrar()
      await limpiar()
    },
  }
}

/** fetch que guarda las cookies como un navegador y llama a la app sin abrir puertos. */
export function fetchConCookies(app: Hono<Env>, extra: Record<string, string> = {}): typeof fetch {
  const jar = new Map<string, string>()
  return (async (entrada: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
    const headers = new Headers(init.headers)
    for (const [k, v] of Object.entries(extra)) headers.set(k, v)
    if (jar.size > 0) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '))
    const res = await app.request(url.startsWith('http') ? url : `http://localhost${url}`, { ...init, headers })
    for (const sc of res.headers.getSetCookie()) {
      const [par = '', ...attrs] = sc.split(';')
      const i = par.indexOf('=')
      const nombre = par.slice(0, i).trim()
      const valor = par.slice(i + 1).trim()
      if (valor === '' || attrs.some((a) => /^\s*max-age=0\s*$/i.test(a))) jar.delete(nombre)
      else jar.set(nombre, valor)
    }
    return res
  }) as typeof fetch
}

/** Último código de 6 dígitos (o token del enlace) que llegó al buzón para ese correo. */
export function ultimoCodigo(arnes: Pick<Arnes, 'buzon'>, para: string): string {
  const m = arnes.buzon.listar().find((x) => x.to === para)
  const r = m && /es (\d{6})|token=([0-9a-f]{64})/.exec(m.body)
  if (!r) throw new Error(`No hay mensajes para ${para}`)
  return r[1] ?? r[2] ?? ''
}

// La API no acepta dos veces el mismo código de 30 s: cada llamada usa el paso siguiente.
const ultimoPaso = new Map<string, number>()
/** Código TOTP aceptable que aún no se usó para ese secreto (lo que haría la app autenticadora). */
export function totp(secret: string): string {
  const actual = Math.floor(Date.now() / 30_000)
  const paso = Math.max(actual - 1, (ultimoPaso.get(secret) ?? actual - 2) + 1)
  if (paso > actual + 1) throw new Error('Ya se usaron todos los códigos de esta ventana de 30 s')
  ultimoPaso.set(secret, paso)
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30, algorithm: 'SHA1' }).generate({ timestamp: paso * 30_000 })
}

let n = 0
export const CLAVE = 'clave-segura-123'

/** Cuenta con el correo verificado y la sesión abierta. Con `con2fa`, también con el 2FA activo. */
export async function usuarioListo(arnes: Arnes, nick?: string, opciones: { con2fa?: boolean } = {}) {
  n += 1
  const nickname = nick ?? `user${n}${Math.floor(Math.random() * 1000)}`
  const email = `${nickname.toLowerCase()}@example.com`
  const app: Backend = await arnes.cliente()
  await app.auth.signUp({ email, password: CLAVE, firstName: 'Nombre', lastName: 'Apellido', nickname, acceptPrivacy: true })
  await app.auth.verifyEmail(email, ultimoCodigo(arnes, email))
  let secret = ''
  if (opciones.con2fa) {
    const f = await app.auth.enrollTotp()
    await app.auth.verifyTotpEnrollment(f.factorId, totp(f.secret))
    secret = f.secret
  }
  const id = app.auth.getSession()?.user.id ?? ''
  return { app, db: app.db, id, email, nickname, secret }
}
