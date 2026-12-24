// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { BuzonDev, correoResend, ErrorCorreo } from '../src/correo/correo.ts'
import { correoRecuperacion, correoVerificacion } from '../src/correo/plantillas.ts'

describe('correo', () => {
  test('Resend recibe remitente, destino, asunto, texto y HTML; un error del proveedor lanza ErrorCorreo', async () => {
    const pedidos: { url: string; init: RequestInit }[] = []
    let status = 200
    const falso = (async (url: string | URL, init: RequestInit = {}) => {
      pedidos.push({ url: String(url), init })
      return new Response('{}', { status })
    }) as typeof fetch
    const correo = correoResend('re_clave', 'Grimorio <no@ejemplo.com>', falso)
    await correo.enviar(correoVerificacion('ana@example.com', '123456'))
    const p = pedidos[0]
    expect(p?.url).toBe('https://api.resend.com/emails')
    expect(new Headers(p?.init.headers).get('authorization')).toBe('Bearer re_clave')
    const cuerpo = JSON.parse(String(p?.init.body)) as Record<string, unknown>
    expect(cuerpo).toMatchObject({ from: 'Grimorio <no@ejemplo.com>', to: ['ana@example.com'], subject: 'Verifica tu correo' })
    expect(String(cuerpo.text)).toContain('123456')
    expect(String(cuerpo.html)).toContain('123456')
    status = 422
    await expect(correo.enviar(correoVerificacion('ana@example.com', '000000'))).rejects.toBeInstanceOf(ErrorCorreo)
  })

  test('las plantillas escapan el HTML y el buzón dev guarda lo enviado', async () => {
    const m = correoRecuperacion('ana@example.com', 'https://grimorio.app/restablecer#token=<x>')
    expect(m.html).toContain('#token=&lt;x&gt;')
    const buzon = new BuzonDev()
    await buzon.enviar(m)
    expect(buzon.listar()).toMatchObject([{ to: 'ana@example.com', subject: 'Restablece tu contraseña' }])
    buzon.vaciar()
    expect(buzon.listar()).toEqual([])
  })
})
