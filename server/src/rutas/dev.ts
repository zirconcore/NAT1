import { Hono } from 'hono'
import { codigoActual } from '../auth/totp.ts'
import type { Deps, Env } from '../tipos.ts'

/**
 * Solo con DEV_TOOLS=1 (nunca en producción): el Buzón dev con los correos enviados, los
 * códigos TOTP vigentes de cada cuenta y un botón para empezar con la base vacía.
 */
export function rutasDev({ base, buzon }: Deps) {
  const app = new Hono<Env>()
  app.get('/buzon', (c) => c.json({ messages: buzon?.listar() ?? [] }))
  app.delete('/buzon', (c) => {
    buzon?.vaciar()
    return c.json({ ok: true })
  })
  app.get('/totp', async (c) => {
    const filas = await base.query<{ email: string; nickname: string; secret: string }>(
      `select u.email, coalesce(p.nickname::text, '') as nickname, f.secret
         from auth.mfa_factors f join auth.users u on u.id = f.user_id left join public.profiles p on p.id = u.id
        where f.verified_at is not null order by u.created_at, f.created_at`,
    )
    return c.json({ codes: filas.map((f) => ({ email: f.email, nickname: f.nickname, code: codigoActual(f.secret) })) })
  })
  app.post('/reiniciar', async (c) => {
    await base.tx(async (q) => {
      await q.query('delete from storage.objects')
      await q.query('delete from auth.users')
    })
    buzon?.vaciar()
    return c.json({ ok: true })
  })
  return app
}
