// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { reenviar } from '../../functions/api/[[ruta]].ts'

const env = { API_ORIGIN: 'https://api.ejemplo.up.railway.app', PROXY_SECRET: 's'.repeat(40) }

describe('Pages Function /api/*', () => {
  test('reenvía ruta, método, cuerpo y cookies, y pone el secreto y la IP real', async () => {
    let visto: { url: string; init: RequestInit } | null = null
    const falso = (async (url: string | URL, init: RequestInit = {}) => {
      visto = { url: String(url), init }
      return new Response('{"ok":true}', { status: 200, headers: { 'set-cookie': '__Host-grimorio=abc; Path=/; HttpOnly; Secure' } })
    }) as typeof fetch
    const request = new Request('https://grimorio.pages.dev/api/db?x=1', {
      method: 'POST',
      headers: { cookie: '__Host-grimorio=abc', 'x-grimorio': '1', 'x-proxy-secret': 'falso', 'cf-connecting-ip': '203.0.113.7' },
      body: '{"op":"select"}',
    })
    const r = await reenviar({ request, env }, falso)
    expect(r.status).toBe(200)
    expect(r.headers.get('set-cookie')).toContain('__Host-grimorio=abc')
    const v = visto as unknown as { url: string; init: RequestInit }
    expect(v.url).toBe('https://api.ejemplo.up.railway.app/api/db?x=1')
    expect(v.init.method).toBe('POST')
    const h = new Headers(v.init.headers)
    expect(h.get('x-proxy-secret')).toBe(env.PROXY_SECRET)
    expect(h.get('x-forwarded-for')).toBe('203.0.113.7')
    expect(h.get('cookie')).toBe('__Host-grimorio=abc')
    expect(h.get('x-forwarded-host')).toBe('grimorio.pages.dev')
  })

  test('sin configurar responde 503 y si la API no responde, 502', async () => {
    const request = new Request('https://grimorio.pages.dev/api/salud')
    expect((await reenviar({ request, env: {} })).status).toBe(503)
    const caida = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    const r = await reenviar({ request, env }, caida)
    expect(r.status).toBe(502)
    expect(await r.json()).toMatchObject({ error: { code: 'UNAVAILABLE' } })
  })
})
