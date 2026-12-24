import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getConnInfo } from '@hono/node-server/conninfo'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { iguales } from './auth/cripto.ts'
import { rutasAuth } from './auth/rutas.ts'
import { leerSesion, quitarCookie, tokenDeCookie } from './auth/sesiones.ts'
import { deErrorPg, ErrorApi } from './errores.ts'
import { rutasArchivos } from './rutas/archivos.ts'
import { rutasDatos } from './rutas/datos.ts'
import { rutasDev } from './rutas/dev.ts'
import { Hub, rutasTiempoReal } from './rutas/tiempo-real.ts'
import type { Ctx, Deps, Env } from './tipos.ts'

function ipDe(c: Ctx, confiarEnProxy: boolean): string {
  if (confiarEnProxy) {
    const reenviada = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
    if (reenviada) return reenviada
  }
  try {
    return getConnInfo(c).remote.address ?? 'desconocida'
  } catch {
    return 'local'
  }
}

/** Arma la API completa. `latidoMs` solo cambia en las pruebas del tiempo real. */
export function crearApp(d: Deps, opciones: { latidoMs?: number } = {}) {
  const { base, config } = d
  const app = new Hono<Env>()
  const hub = new Hub(base)

  app.onError((e, c) => {
    const api = e instanceof ErrorApi ? e : deErrorPg(e)
    if (api) {
      if (api.status === 401 && api.code === 'NOT_AUTHENTICATED' && tokenDeCookie(c, config.produccion)) quitarCookie(c, config.produccion)
      return c.json({ error: { kind: api.kind, code: api.code, message: api.message } }, api.status as 400)
    }
    console.error(`[api] ${c.req.method} ${c.req.path}`, e)
    return c.json({ error: { kind: 'db', code: 'UNKNOWN', message: 'Error interno' } }, 500)
  })

  app.get('/api/salud', async (c) => {
    await base.query('select 1')
    return c.json({ ok: true })
  })

  // Solo se atiende lo que llega por la Pages Function (que agrega el secreto).
  app.use('/api/*', async (c, next) => {
    if (config.proxySecret && !iguales(c.req.header('x-proxy-secret') ?? '', config.proxySecret)) {
      return c.json({ error: { kind: 'db', code: 'FORBIDDEN', message: 'Acceso directo no permitido' } }, 403)
    }
    c.set('ip', ipDe(c, Boolean(config.proxySecret)))
    // Contra CSRF: un formulario de otro sitio no puede mandar este encabezado.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && c.req.header('x-grimorio') !== '1') {
      return c.json({ error: { kind: 'db', code: 'FORBIDDEN', message: 'Falta el encabezado de la app' } }, 403)
    }
    const token = tokenDeCookie(c, config.produccion)
    const sesion = token ? await leerSesion(base, token) : null
    if (token && !sesion) quitarCookie(c, config.produccion)
    c.set('sesion', sesion)
    await next()
    if (!c.req.path.startsWith('/api/archivos/')) c.header('cache-control', 'no-store')
    c.header('x-content-type-options', 'nosniff')
  })

  app.route('/api/auth', rutasAuth(d))
  app.route('/api/db', rutasDatos(d))
  app.route('/api/archivos', rutasArchivos(d))
  app.route('/api/tiempo-real', rutasTiempoReal(d, hub, opciones.latidoMs))
  if (config.devTools) app.route('/api/dev', rutasDev(d))
  app.all('/api/*', (c) => c.json({ error: { kind: 'db', code: 'NOT_FOUND', message: 'No existe' } }, 404))

  // Pruebas E2E y vista previa local: la misma API sirve también el front compilado.
  if (config.servirEstaticos) {
    const raiz = config.servirEstaticos
    app.use('/*', serveStatic({ root: raiz }))
    app.get('*', async (c) => c.html(await readFile(join(raiz, 'index.html'), 'utf8')))
  }

  return {
    app,
    hub,
    iniciar: () => hub.iniciar(),
    cerrar: () => hub.cerrar(),
  }
}
