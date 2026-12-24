import { Hono } from 'hono'
import type { Consulta } from '../db/base.ts'
import { ErrorCorreo, type Mensaje } from '../correo/correo.ts'
import { correoCambio, correoRecuperacion, correoVerificacion } from '../correo/plantillas.ts'
import { ErrorApi, errorAuth } from '../errores.ts'
import { cuerpo, EMAIL, normalizarCorreo, sesionCompleta, texto, textoOpcional, type Ctx, type Deps, type Env } from '../tipos.ts'
import { emitirCodigo, usarCodigo, usarToken } from './codigos.ts'
import { hashClave, hashDeRelleno, tokenAleatorio, verificarClave } from './cripto.ts'
import { QUINCE_MIN } from './limites.ts'
import { aJson, crearSesion, leerSesion, ponerCookie, quitarCookie, type Etapa, type SesionActual } from './sesiones.ts'
import { nuevoSecreto, pasoValido, totpDe } from './totp.ts'

const NICK = /^[A-Za-z0-9_]{3,20}$/
const MIN_CLAVE = 10

/** Rutas de cuentas: registro, login, 2FA opcional, recuperación y ajustes sensibles (spec §4). */
export function rutasAuth(d: Deps) {
  const { base, config, correo, limites } = d
  const segura = config.produccion
  const app = new Hono<Env>()

  const ua = (c: Ctx) => c.req.header('user-agent') ?? null
  const ip = (c: Ctx) => c.get('ip')

  /** Envía dentro de la transacción: si el proveedor falla, no queda nada a medias. */
  const enviar = async (m: Mensaje) => {
    try {
      await correo.enviar(m)
    } catch (e) {
      if (!(e instanceof ErrorCorreo)) console.error('[correo] no se pudo enviar', e)
      throw errorAuth('EMAIL_SEND_FAILED', 502)
    }
  }

  /** Abre una sesión nueva (y cierra la de la cookie actual, si había) y responde con ella. */
  const abrirSesion = async (c: Ctx, q: Consulta, userId: string, etapa: Etapa) => {
    const anterior = c.get('sesion')
    if (anterior) await q.query('delete from auth.sessions where id = $1', [anterior.id])
    const token = await crearSesion(q, userId, etapa, ua(c))
    ponerCookie(c, segura, token, etapa)
    return token
  }

  const responderSesion = async (c: Ctx, token: string | null) => {
    const s = token ? await leerSesion(base, token) : null
    return c.json({ session: aJson(s) })
  }

  const validarClaveNueva = (o: Record<string, unknown>, campo = 'password') => {
    const clave = o[campo]
    if (typeof clave !== 'string' || clave.length > 200) throw errorAuth('INVALID_INPUT')
    if (clave.length < MIN_CLAVE) throw errorAuth('WEAK_PASSWORD')
    return clave
  }

  const claveActualCorrecta = async (userId: string, clave: unknown) => {
    if (typeof clave !== 'string' || clave === '') throw errorAuth('CURRENT_PASSWORD_INVALID', 403)
    const [u] = await base.query<{ password_hash: string }>('select password_hash from auth.users where id = $1', [userId])
    if (!u || !(await verificarClave(clave, u.password_hash))) throw errorAuth('CURRENT_PASSWORD_INVALID', 403)
  }

  /** Valida un TOTP contra los autenticadores verificados; guarda el paso para no aceptarlo dos veces. */
  const totpCorrecto = async (userId: string, codigo: string): Promise<boolean> => {
    const factores = await base.query<{ id: string; secret: string; last_step: number | null }>(
      'select id, secret, last_step from auth.mfa_factors where user_id = $1 and verified_at is not null',
      [userId],
    )
    for (const f of factores) {
      const paso = pasoValido(f.secret, codigo)
      if (paso === null || (f.last_step !== null && paso <= f.last_step)) continue
      const r = await base.query('update auth.mfa_factors set last_step = $2 where id = $1 and (last_step is null or last_step < $2) returning id', [f.id, paso])
      if (r.length > 0) return true
    }
    return false
  }

  const requiereDesafio = (c: Ctx): SesionActual => {
    const s = c.get('sesion')
    if (!s || (s.etapa !== 'mfa' && s.etapa !== 'recovery')) throw errorAuth('NOT_AUTHENTICATED', 401)
    return s
  }

  // ── Sesión ────────────────────────────────────────────────────────────────
  app.get('/sesion', (c) => c.json({ session: aJson(c.get('sesion')), dev: config.devTools }))

  // ── Registro y verificación del correo ────────────────────────────────────
  app.post('/registro', async (c) => {
    limites.contar(`registro:${ip(c)}`, 5, QUINCE_MIN)
    const o = await cuerpo(c)
    const email = normalizarCorreo(texto(o, 'email', 254))
    const firstName = texto(o, 'firstName', 60)
    const lastName = texto(o, 'lastName', 60)
    const nickname = texto(o, 'nickname', 20)
    const password = validarClaveNueva(o)
    if (!EMAIL.test(email) || !NICK.test(nickname) || o.acceptPrivacy !== true) throw errorAuth('INVALID_INPUT')
    const hash = await hashClave(password)
    await base.tx(async (q) => {
      if ((await q.query('select 1 from auth.users where email = $1', [email])).length > 0) throw errorAuth('EMAIL_TAKEN', 409)
      const [libre] = await q.query<{ ok: boolean }>('select public.nick_available($1) as ok', [nickname])
      if (!libre?.ok) throw errorAuth('NICK_TAKEN', 409)
      const [u] = await q.query<{ id: string }>(
        'insert into auth.users (email, password_hash, signup_meta) values ($1, $2, $3) returning id',
        [email, hash, JSON.stringify({ first_name: firstName, last_name: lastName, nickname })],
      )
      if (!u) throw new Error('No se creó el usuario')
      const codigo = await emitirCodigo(q, u.id, 'signup', email)
      await enviar(correoVerificacion(email, codigo))
    })
    return c.json({ ok: true }, 201)
  })

  app.post('/verificar-correo', async (c) => {
    limites.contar(`codigo:${ip(c)}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    const email = normalizarCorreo(texto(o, 'email', 254))
    const { userId } = await usarCodigo(base, 'signup', email, texto(o, 'code', 12))
    const token = await base.tx(async (q) => {
      await q.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [userId])
      return abrirSesion(c, q, userId, 'full')
    })
    return responderSesion(c, token)
  })

  app.post('/reenviar-correo', async (c) => {
    const o = await cuerpo(c)
    const email = normalizarCorreo(texto(o, 'email', 254))
    limites.contar(`correo:${ip(c)}`, 5, QUINCE_MIN)
    limites.contar(`correo:${email}`, 3, QUINCE_MIN)
    await base.tx(async (q) => {
      const [u] = await q.query<{ id: string }>('select id from auth.users where email = $1 and email_confirmed_at is null', [email])
      if (!u) return
      await enviar(correoVerificacion(email, await emitirCodigo(q, u.id, 'signup', email)))
    })
    return c.json({ ok: true })
  })

  // ── Entrar y salir ────────────────────────────────────────────────────────
  app.post('/entrar', async (c) => {
    const o = await cuerpo(c)
    const email = normalizarCorreo(texto(o, 'email', 254))
    const clave = texto(o, 'password', 200)
    limites.contar(`entrar:${ip(c)}`, 10, QUINCE_MIN)
    limites.contar(`entrar:${email}`, 10, QUINCE_MIN)
    const [u] = await base.query<{ id: string; password_hash: string; confirmado: boolean; tiene_totp: boolean }>(
      `select u.id, u.password_hash, u.email_confirmed_at is not null as confirmado,
              exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.verified_at is not null) as tiene_totp
         from auth.users u where u.email = $1`,
      [email],
    )
    const ok = u ? await verificarClave(clave, u.password_hash) : (await verificarClave(clave, await hashDeRelleno()), false)
    if (!u || !ok) throw errorAuth('INVALID_CREDENTIALS', 401)
    if (!u.confirmado) throw errorAuth('EMAIL_NOT_CONFIRMED', 403)
    const token = await base.tx((q) => abrirSesion(c, q, u.id, u.tiene_totp ? 'mfa' : 'full'))
    return responderSesion(c, token)
  })

  app.post('/salir', async (c) => {
    const s = c.get('sesion')
    if (s) await base.query('delete from auth.sessions where id = $1', [s.id])
    quitarCookie(c, segura)
    return c.json({ session: null })
  })

  // ── 2FA en el login (o antes de cambiar la contraseña al recuperar) ──────
  app.post('/2fa/desafio', async (c) => {
    const s = requiereDesafio(c)
    limites.contar(`totp:${s.userId}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    if (!(await totpCorrecto(s.userId, texto(o, 'code', 12)))) throw errorAuth('OTP_INVALID')
    if (s.etapa === 'recovery') {
      await base.query('update auth.sessions set mfa_ok = true where id = $1', [s.id])
      return c.json({ session: aJson({ ...s, mfaOk: true }) })
    }
    return responderSesion(c, await base.tx((q) => abrirSesion(c, q, s.userId, 'full')))
  })

  app.post('/2fa/respaldo', async (c) => {
    const s = requiereDesafio(c)
    limites.contar(`totp:${s.userId}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    const [r] = await base.query<{ ok: boolean }>('select public.consume_recovery_code($1, $2) as ok', [s.userId, texto(o, 'code', 40)])
    if (!r?.ok) throw errorAuth('RECOVERY_CODE_INVALID')
    // Usar un código de respaldo apaga el 2FA; se puede activar de nuevo en Ajustes.
    const token = await base.tx(async (q) => {
      await q.query('delete from auth.mfa_factors where user_id = $1', [s.userId])
      await q.query('delete from public.mfa_recovery_codes where user_id = $1', [s.userId])
      if (s.etapa === 'recovery') {
        await q.query('update auth.sessions set mfa_ok = true where id = $1', [s.id])
        return null
      }
      return abrirSesion(c, q, s.userId, 'full')
    })
    if (token === null) return c.json({ session: aJson({ ...s, mfaOk: true, tieneTotp: false }) })
    return responderSesion(c, token)
  })

  // ── 2FA desde Ajustes (opcional) ──────────────────────────────────────────
  app.post('/2fa/inscribir', async (c) => {
    const s = sesionCompleta(c)
    const o = await cuerpo(c).catch(() => ({}) as Record<string, unknown>)
    const nombre = textoOpcional(o, 'name', 60) ?? 'Autenticador'
    const secreto = nuevoSecreto()
    const f = await base.tx(async (q) => {
      await q.query('delete from auth.mfa_factors where user_id = $1 and verified_at is null', [s.userId])
      const [fila] = await q.query<{ id: string }>('insert into auth.mfa_factors (user_id, name, secret) values ($1, $2, $3) returning id', [
        s.userId,
        nombre,
        secreto,
      ])
      return fila
    })
    if (!f) throw new Error('No se creó el autenticador')
    return c.json({ factorId: f.id, secret: secreto, uri: totpDe(secreto, s.email).toString() })
  })

  app.post('/2fa/confirmar', async (c) => {
    const s = sesionCompleta(c)
    limites.contar(`totp:${s.userId}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    const factorId = texto(o, 'factorId', 64)
    const [f] = await base.query<{ secret: string }>(
      "select secret from auth.mfa_factors where id::text = $1 and user_id = $2 and verified_at is null",
      [factorId, s.userId],
    )
    const paso = f ? pasoValido(f.secret, texto(o, 'code', 12)) : null
    if (!f || paso === null) throw errorAuth('OTP_INVALID')
    await base.query('update auth.mfa_factors set verified_at = now(), last_step = $2 where id::text = $1', [factorId, paso])
    return c.json({ session: aJson({ ...s, tieneTotp: true }) })
  })

  app.get('/2fa/factores', async (c) => {
    const s = sesionCompleta(c)
    const filas = await base.query<{ id: string; name: string; created_at: Date }>(
      'select id, name, created_at from auth.mfa_factors where user_id = $1 and verified_at is not null order by created_at',
      [s.userId],
    )
    return c.json({ factors: filas.map((f) => ({ id: f.id, name: f.name, createdAt: new Date(f.created_at).toISOString() })) })
  })

  app.delete('/2fa/factores/:id', async (c) => {
    const s = sesionCompleta(c)
    const [n] = await base.query<{ n: number }>('select count(*)::int as n from auth.mfa_factors where user_id = $1 and verified_at is not null', [s.userId])
    if ((n?.n ?? 0) <= 1) throw errorAuth('LAST_FACTOR')
    await base.query('delete from auth.mfa_factors where id::text = $1 and user_id = $2', [c.req.param('id'), s.userId])
    return c.json({ ok: true })
  })

  app.post('/2fa/desactivar', async (c) => {
    const s = sesionCompleta(c)
    limites.contar(`totp:${s.userId}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    if (!(await totpCorrecto(s.userId, texto(o, 'code', 12)))) throw errorAuth('OTP_INVALID')
    await base.tx(async (q) => {
      await q.query('delete from auth.mfa_factors where user_id = $1', [s.userId])
      await q.query('delete from public.mfa_recovery_codes where user_id = $1', [s.userId])
    })
    return c.json({ session: aJson({ ...s, tieneTotp: false }) })
  })

  // ── Recuperar la contraseña ───────────────────────────────────────────────
  app.post('/recuperar', async (c) => {
    const o = await cuerpo(c)
    const email = normalizarCorreo(texto(o, 'email', 254))
    limites.contar(`correo:${ip(c)}`, 5, QUINCE_MIN)
    limites.contar(`correo:${email}`, 3, QUINCE_MIN)
    await base.tx(async (q) => {
      const [u] = await q.query<{ id: string }>('select id from auth.users where email = $1', [email])
      if (!u) return // misma respuesta exista o no la cuenta
      const token = await emitirCodigo(q, u.id, 'recovery', email, tokenAleatorio())
      await enviar(correoRecuperacion(email, `${config.appUrl}/restablecer#token=${token}`))
    })
    return c.json({ ok: true })
  })

  app.post('/recuperar/abrir', async (c) => {
    limites.contar(`codigo:${ip(c)}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    const r = await usarToken(base, 'recovery', texto(o, 'token', 64))
    if (!r) throw errorAuth('OTP_INVALID')
    return responderSesion(c, await base.tx((q) => abrirSesion(c, q, r.userId, 'recovery')))
  })

  // ── Ajustes sensibles: piden la contraseña actual ─────────────────────────
  app.post('/clave', async (c) => {
    const s = c.get('sesion')
    if (!s || s.etapa === 'mfa') throw errorAuth('NOT_AUTHENTICATED', 401)
    const o = await cuerpo(c)
    const clave = validarClaveNueva(o)
    if (s.etapa === 'recovery') {
      if (s.tieneTotp && !s.mfaOk) throw errorAuth('MFA_REQUIRED', 403)
    } else {
      limites.contar(`clave:${s.userId}`, 10, QUINCE_MIN)
      await claveActualCorrecta(s.userId, o.currentPassword)
    }
    const hash = await hashClave(clave)
    const token = await base.tx(async (q) => {
      await q.query('update auth.users set password_hash = $2 where id = $1', [s.userId, hash])
      // Se cierran todas las demás sesiones; la de recuperación pasa a ser una sesión normal.
      await q.query('delete from auth.sessions where user_id = $1 and id <> $2', [s.userId, s.id])
      return s.etapa === 'recovery' ? abrirSesion(c, q, s.userId, 'full') : null
    })
    if (token) return responderSesion(c, token)
    return c.json({ session: aJson(s) })
  })

  app.post('/correo', async (c) => {
    const s = sesionCompleta(c)
    limites.contar(`clave:${s.userId}`, 10, QUINCE_MIN)
    limites.contar(`correo:${ip(c)}`, 5, QUINCE_MIN)
    const o = await cuerpo(c)
    await claveActualCorrecta(s.userId, o.password)
    const nuevo = normalizarCorreo(texto(o, 'newEmail', 254))
    if (!EMAIL.test(nuevo)) throw errorAuth('INVALID_INPUT')
    await base.tx(async (q) => {
      if ((await q.query('select 1 from auth.users where email = $1', [nuevo])).length > 0) throw errorAuth('EMAIL_TAKEN', 409)
      await enviar(correoCambio(nuevo, await emitirCodigo(q, s.userId, 'email_change', nuevo)))
    })
    return c.json({ ok: true })
  })

  app.post('/correo/confirmar', async (c) => {
    const s = sesionCompleta(c)
    limites.contar(`codigo:${ip(c)}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    const nuevo = normalizarCorreo(texto(o, 'newEmail', 254))
    const { userId } = await usarCodigo(base, 'email_change', nuevo, texto(o, 'code', 12))
    if (userId !== s.userId) throw errorAuth('OTP_INVALID')
    try {
      await base.query('update auth.users set email = $2, email_confirmed_at = now() where id = $1', [s.userId, nuevo])
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw errorAuth('EMAIL_TAKEN', 409)
      throw e
    }
    return c.json({ session: aJson({ ...s, email: nuevo }) })
  })

  app.post('/cuenta/borrar', async (c) => {
    const s = sesionCompleta(c)
    limites.contar(`clave:${s.userId}`, 10, QUINCE_MIN)
    const o = await cuerpo(c)
    await claveActualCorrecta(s.userId, o.password)
    await base.tx(async (q) => {
      // Operación del sistema: pasa aunque alguna mesa esté cerrada.
      await q.query("select set_config('app.sistema', 'on', true), set_config('app.via_rpc', 'on', true)")
      // Las mesas que dirige y tienen otro máster pasan a ese máster (el más antiguo) en vez de borrarse.
      await q.query(
        `update public.mesas m
            set master_id = (select x.user_id from public.mesa_members x
                              where x.mesa_id = m.id and x.role = 'master' and x.user_id <> $1
                              order by x.joined_at limit 1)
          where m.master_id = $1
            and exists (select 1 from public.mesa_members x where x.mesa_id = m.id and x.role = 'master' and x.user_id <> $1)`,
        [s.userId],
      )
      // Archivos propios y los de las mesas que siguen siendo suyas (se borran en cascada).
      await q.query(
        `delete from storage.objects
          where owner = $1
             or (bucket_id in ('portraits', 'mesa-assets')
                 and (storage.foldername(name))[1] in (select id::text from public.mesas where master_id = $1))`,
        [s.userId],
      )
      await q.query('delete from auth.users where id = $1', [s.userId])
    })
    quitarCookie(c, segura)
    return c.json({ session: null })
  })

  app.all('*', () => {
    throw new ErrorApi(404, 'auth', 'NOT_FOUND')
  })

  return app
}
