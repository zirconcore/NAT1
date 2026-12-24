// @vitest-environment node
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { CLAVE, crearArnes, totp, ultimoCodigo, usuarioListo, type Arnes } from './arnes.ts'

let arnes: Arnes
beforeAll(async () => {
  arnes = await crearArnes()
}, 60_000)
afterAll(async () => {
  await arnes.cerrar()
})

const datos = (nickname: string, email = `${nickname.toLowerCase()}@example.com`) =>
  ({ email, password: CLAVE, firstName: 'Ana', lastName: 'Ríos', nickname, acceptPrivacy: true }) as const

describe('registro sin celular ni 2FA obligatorio', () => {
  test('correo → código → sesión completa y perfil creado', async () => {
    const app = await arnes.cliente()
    expect(await app.db.rpc('nick_available', { p_nick: 'Sebas_1' })).toBe(true)
    await app.auth.signUp({ ...datos('Sebas_1'), email: 'Sebas@Example.com' })
    expect(app.auth.getSession()).toBeNull()
    expect(await app.db.rpc('nick_available', { p_nick: 'sebas_1' })).toBe(false)

    await expect(app.auth.verifyEmail('sebas@example.com', '000000')).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await app.auth.verifyEmail('sebas@example.com', ultimoCodigo(arnes, 'sebas@example.com'))
    expect(app.auth.getSession()).toMatchObject({ mfaPending: false, hasTotp: false, recovery: false, user: { email: 'sebas@example.com' } })

    const [perfil] = await app.db.select<{ nickname: string; first_name: string }>('profiles')
    expect(perfil).toMatchObject({ nickname: 'Sebas_1', first_name: 'Ana' })
    const [editado] = await app.db.update<{ first_name: string }>('profiles', { id: app.auth.getSession()?.user.id }, { first_name: 'Sebas' })
    expect(editado?.first_name).toBe('Sebas')
  })

  test('el correo y el nick no se repiten; la contraseña corta y los datos raros se rechazan', async () => {
    const a = await usuarioListo(arnes, 'Repetido')
    const app = await arnes.cliente()
    await expect(app.auth.signUp(datos('Otro', a.email))).rejects.toMatchObject({ code: 'EMAIL_TAKEN' })
    await expect(app.auth.signUp(datos('repetido', 'nuevo@example.com'))).rejects.toMatchObject({ code: 'NICK_TAKEN' })
    await expect(app.auth.signUp({ ...datos('Corto'), password: 'corta' })).rejects.toMatchObject({ code: 'WEAK_PASSWORD' })
    await expect(app.auth.signUp({ ...datos('Mal nick!') })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  })

  test('sin verificar el correo no entra; tras 5 fallos el código deja de servir', async () => {
    const app = await arnes.cliente()
    await app.auth.signUp(datos('Lento'))
    await expect(app.auth.signIn('lento@example.com', CLAVE)).rejects.toMatchObject({ code: 'EMAIL_NOT_CONFIRMED' })
    for (let i = 0; i < 5; i++) await expect(app.auth.verifyEmail('lento@example.com', '999999')).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await expect(app.auth.verifyEmail('lento@example.com', ultimoCodigo(arnes, 'lento@example.com'))).rejects.toMatchObject({ code: 'OTP_EXPIRED' })
    await app.auth.resendEmail('lento@example.com')
    await app.auth.verifyEmail('lento@example.com', ultimoCodigo(arnes, 'lento@example.com'))
    expect(app.auth.getSession()?.user.email).toBe('lento@example.com')
  })

  test('sin sesión no hay datos; con contraseña mala tampoco', async () => {
    const u = await usuarioListo(arnes)
    await u.app.auth.signOut()
    await expect(u.db.select('profiles')).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' })
    await expect(u.app.auth.signIn(u.email, 'mala-clave-000')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    await expect(u.app.auth.signIn('nadie@example.com', CLAVE)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    await u.app.auth.signIn(u.email, CLAVE)
    expect(u.app.auth.getSession()).toMatchObject({ mfaPending: false })
    expect((await u.db.select('profiles')).length).toBe(1)
  })
})

describe('2FA opcional desde Ajustes', () => {
  test('activarlo hace que el login pida el código; el mismo código no sirve dos veces', async () => {
    const u = await usuarioListo(arnes)
    const f = await u.app.auth.enrollTotp('Mi teléfono')
    await expect(u.app.auth.verifyTotpEnrollment(f.factorId, '123456')).rejects.toMatchObject({ code: 'OTP_INVALID' })
    const primero = totp(f.secret)
    await u.app.auth.verifyTotpEnrollment(f.factorId, primero)
    expect(u.app.auth.getSession()).toMatchObject({ hasTotp: true, mfaPending: false })
    expect(await u.app.auth.listFactors()).toMatchObject([{ name: 'Mi teléfono' }])
    expect(await u.db.rpc<string[]>('generate_recovery_codes')).toHaveLength(8)

    await u.app.auth.signOut()
    await u.app.auth.signIn(u.email, CLAVE)
    expect(u.app.auth.getSession()).toMatchObject({ mfaPending: true, hasTotp: true })
    // Con la contraseña sola no hay datos de juego.
    await expect(u.db.select('mesas')).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' })
    expect(u.app.auth.getSession()).toBeNull()
    await u.app.auth.signIn(u.email, CLAVE)
    await expect(u.app.auth.challengeTotp(primero)).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await u.app.auth.challengeTotp(totp(f.secret))
    expect(u.app.auth.getSession()).toMatchObject({ mfaPending: false, hasTotp: true })
    expect(await u.db.select('mesas')).toEqual([])
  })

  test('un código de respaldo entra y apaga el 2FA; no se puede usar dos veces', async () => {
    const u = await usuarioListo(arnes, undefined, { con2fa: true })
    const codigos = await u.db.rpc<string[]>('generate_recovery_codes')
    expect(new Set(codigos).size).toBe(8)
    expect(await u.db.rpc('recovery_codes_left')).toBe(8)
    await u.app.auth.signOut()
    await u.app.auth.signIn(u.email, CLAVE)
    await expect(u.app.auth.redeemRecoveryCode('zzzzz-zzzzz')).rejects.toMatchObject({ code: 'RECOVERY_CODE_INVALID' })
    await u.app.auth.redeemRecoveryCode(codigos[0] ?? '')
    expect(u.app.auth.getSession()).toMatchObject({ mfaPending: false, hasTotp: false })
    expect(await u.db.rpc('recovery_codes_left')).toBe(0)
    await u.app.auth.signOut()
    await u.app.auth.signIn(u.email, CLAVE)
    expect(u.app.auth.getSession()).toMatchObject({ mfaPending: false })
  })

  test('desactivar pide un código vigente; quitar el único autenticador no se permite', async () => {
    const u = await usuarioListo(arnes, undefined, { con2fa: true })
    const [f] = await u.app.auth.listFactors()
    await expect(u.app.auth.removeFactor(f?.id ?? '')).rejects.toMatchObject({ code: 'LAST_FACTOR' })
    await expect(u.app.auth.disableTotp('000000')).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await u.app.auth.disableTotp(totp(u.secret))
    expect(u.app.auth.getSession()).toMatchObject({ hasTotp: false })
    expect(await u.app.auth.listFactors()).toEqual([])
  })
})

describe('recuperación, contraseña y correo', () => {
  test('el enlace abre una sesión de recuperación que pide el TOTP antes de cambiar la contraseña', async () => {
    const u = await usuarioListo(arnes, undefined, { con2fa: true })
    const otro = await arnes.cliente()
    await otro.auth.signIn(u.email, CLAVE)
    await u.app.auth.signOut()
    await u.app.auth.requestPasswordReset('noexiste@example.com')
    await u.app.auth.requestPasswordReset(u.email)
    const token = ultimoCodigo(arnes, u.email)
    expect(await u.app.auth.startRecovery('/restablecer#token=deadbeef')).toBe(false)
    expect(await u.app.auth.startRecovery(`/restablecer#token=${token}`)).toBe(true)
    expect(u.app.auth.getSession()).toMatchObject({ recovery: true, mfaPending: true })
    await expect(u.db.select('profiles')).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' })
    await u.app.auth.startRecovery(`/restablecer#token=${token}`).then((ok) => expect(ok).toBe(false))
  })

  test('recuperación completa: TOTP, contraseña nueva y se cierran las otras sesiones', async () => {
    const u = await usuarioListo(arnes, undefined, { con2fa: true })
    const otro = await arnes.cliente()
    await otro.auth.signIn(u.email, CLAVE)
    await otro.auth.challengeTotp(totp(u.secret))
    await u.app.auth.signOut()
    await u.app.auth.requestPasswordReset(u.email)
    expect(await u.app.auth.startRecovery(`#token=${ultimoCodigo(arnes, u.email)}`)).toBe(true)
    await expect(u.app.auth.updatePassword('otra-clave-456')).rejects.toMatchObject({ code: 'MFA_REQUIRED' })
    await u.app.auth.challengeTotp(totp(u.secret))
    expect(u.app.auth.getSession()).toMatchObject({ recovery: true, mfaPending: false })
    await u.app.auth.updatePassword('otra-clave-456')
    expect(u.app.auth.getSession()).toMatchObject({ recovery: false, mfaPending: false })
    await expect(otro.db.select('profiles')).rejects.toMatchObject({ code: 'NOT_AUTHENTICATED' })
    await u.app.auth.signOut()
    await expect(u.app.auth.signIn(u.email, CLAVE)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    await u.app.auth.signIn(u.email, 'otra-clave-456')
  })

  test('cambiar la contraseña y el correo pide la contraseña actual', async () => {
    const u = await usuarioListo(arnes)
    await expect(u.app.auth.updatePassword('nueva-clave-789', 'mala')).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' })
    await expect(u.app.auth.updatePassword('nueva-clave-789')).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' })
    await u.app.auth.updatePassword('nueva-clave-789', CLAVE)

    const nuevo = `cambio-${Date.now()}@example.com`
    await expect(u.app.auth.requestEmailChange(nuevo, CLAVE)).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' })
    await u.app.auth.requestEmailChange(nuevo, 'nueva-clave-789')
    await expect(u.app.auth.verifyEmailChange(nuevo, '000000')).rejects.toMatchObject({ code: 'OTP_INVALID' })
    await u.app.auth.verifyEmailChange(nuevo, ultimoCodigo(arnes, nuevo))
    expect(u.app.auth.getSession()?.user.email).toBe(nuevo)
    await u.app.auth.signOut()
    await u.app.auth.signIn(nuevo, 'nueva-clave-789')
  })
})

describe('avatar, borrado de cuenta y protecciones de la API', () => {
  let png: Uint8Array<ArrayBuffer>
  beforeAll(async () => {
    png = new Uint8Array(await sharp({ create: { width: 16, height: 12, channels: 3, background: '#7b4fd6' } }).png().toBuffer())
  })
  const webp = () => new Blob([png], { type: 'image/png' })

  test('cada imagen se decodifica y se guarda de nuevo como WebP; lo corrupto o disfrazado se rechaza', async () => {
    const a = await usuarioListo(arnes)
    const conCola = new Uint8Array([...png, ...new TextEncoder().encode('<script>alert(1)</script>')])
    await a.app.storage.upload('avatars', `${a.id}/cola.webp`, new Blob([conCola]))
    const [fila] = await arnes.base.query<{ data: Uint8Array; content_type: string }>(
      'select data, content_type from storage.objects where bucket_id = $1 and name = $2',
      ['avatars', `${a.id}/cola.webp`],
    )
    expect(fila?.content_type).toBe('image/webp')
    const guardada = new Uint8Array(fila?.data ?? [])
    expect(new TextDecoder().decode(guardada)).not.toContain('<script>')
    expect(await sharp(guardada).metadata()).toMatchObject({ format: 'webp', width: 16, height: 12 })
    // Cabecera de PNG válida y el resto basura: no se puede decodificar.
    const corrupta = new Uint8Array([...png.subarray(0, 40), ...new Uint8Array(200).fill(7)])
    await expect(a.app.storage.upload('avatars', `${a.id}/rota.webp`, new Blob([corrupta]))).rejects.toMatchObject({ code: 'P0001', message: 'INVALID_IMAGE' })
  })

  test('el avatar solo se escribe en la carpeta propia, se valida el tipo real y se lee con ETag', async () => {
    const a = await usuarioListo(arnes)
    const b = await usuarioListo(arnes)
    expect((await a.db.select('profiles', { eq: { id: b.id } })).length).toBe(0)
    await expect(a.app.storage.upload('avatars', `${a.id}/avatar.webp`, webp())).resolves.toBe(`${a.id}/avatar.webp`)
    await expect(a.app.storage.upload('avatars', `${b.id}/avatar.webp`, webp())).rejects.toMatchObject({ code: '42501' })
    await expect(a.app.storage.upload('avatars', `${a.id}/falso.webp`, new Blob(['<svg></svg>'], { type: 'image/webp' }))).rejects.toMatchObject({ code: 'P0001', message: 'FILE_TYPE' })
    // La URL resuelve '..' antes de llegar: termina fuera de la carpeta propia y RLS lo rechaza.
    await expect(a.app.storage.upload('avatars', `${a.id}/../x.webp`, webp())).rejects.toMatchObject({ code: '42501' })
    await expect(a.app.storage.upload('avatars', `${a.id}/.oculto`, webp())).rejects.toMatchObject({ code: 'P0001', message: 'INVALID_INPUT' })

    const url = await a.app.storage.url('avatars', `${a.id}/avatar.webp`)
    expect(url).toBe(`/api/archivos/avatars/${a.id}/avatar.webp`)
    // Sin sesión no se puede leer ningún archivo.
    const ajeno = await arnes.app.request(`http://localhost${url}`)
    expect(ajeno.status).toBe(401)
  })

  test('borrar la cuenta pide la contraseña y elimina usuario, perfil y archivos', async () => {
    const u = await usuarioListo(arnes)
    await u.app.storage.upload('avatars', `${u.id}/avatar.webp`, webp())
    await expect(u.app.auth.deleteAccount('mala')).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' })
    await u.app.auth.deleteAccount(CLAVE)
    expect(u.app.auth.getSession()).toBeNull()
    const [fila] = await arnes.base.query<{ p: number; o: number }>(
      `select (select count(*)::int from public.profiles where id = $1) as p, (select count(*)::int from storage.objects where owner = $1) as o`,
      [u.id],
    )
    expect(fila).toEqual({ p: 0, o: 0 })
  })

  test('sin el encabezado de la app no se aceptan escrituras (CSRF)', async () => {
    const r = await arnes.app.request('http://localhost/api/auth/entrar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'x@example.com', password: CLAVE }),
    })
    expect(r.status).toBe(403)
  })

  test('el SQL raro no pasa: identificadores validados y tablas fuera de public inaccesibles', async () => {
    const u = await usuarioListo(arnes)
    await expect(u.db.select('profiles; drop table x')).rejects.toMatchObject({ code: 'P0001', message: 'INVALID_INPUT' })
    await expect(u.db.select('profiles', { columns: ['id" from auth.users --'] })).rejects.toMatchObject({ code: 'P0001', message: 'INVALID_INPUT' })
    await expect(u.db.select('mfa_recovery_codes')).resolves.toEqual([])
    await expect(u.db.rpc('consume_recovery_code', { p_user: u.id, p_code: 'x' })).rejects.toMatchObject({ code: '42501' })
  })
})

describe('límites y secreto del proxy', () => {
  test('demasiados intentos de login responden RATE_LIMITED', async () => {
    const estricto = await crearArnes({ limitesReales: true })
    try {
      const app = await estricto.cliente()
      for (let i = 0; i < 10; i++) await expect(app.auth.signIn('nadie@example.com', 'x'.repeat(10))).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
      await expect(app.auth.signIn('nadie@example.com', 'x'.repeat(10))).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    } finally {
      await estricto.cerrar()
    }
  }, 60_000)

  test('con PROXY_SECRET, solo responde a quien lo trae (salvo /api/salud)', async () => {
    const secreto = 's'.repeat(40)
    const protegido = await crearArnes({ env: { PROXY_SECRET: secreto } })
    try {
      expect((await protegido.app.request('http://localhost/api/salud')).status).toBe(200)
      expect((await protegido.app.request('http://localhost/api/auth/sesion')).status).toBe(403)
      const ok = await protegido.app.request('http://localhost/api/auth/sesion', { headers: { 'x-proxy-secret': secreto } })
      expect(ok.status).toBe(200)
    } finally {
      await protegido.cerrar()
    }
  }, 60_000)
})
