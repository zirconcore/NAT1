// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { explicarErrorDeBase } from '../src/db/errores-conexion.ts'
import { abrirPg } from '../src/db/pg.ts'

const URL_LOCAL = 'postgresql://postgres:s3cr%40to@localhost:5432/grimorio'
const conCodigo = (code: string, message = 'detalle') => Object.assign(new Error(message), { code })

describe('errores al abrir Postgres', () => {
  test('cada error típico trae qué revisar y nunca muestra la contraseña', () => {
    const casos: [string, RegExp][] = [
      ['28P01', /rechazó la contraseña del usuario «postgres»/],
      ['3D000', /La base «grimorio» no existe en localhost:5432/],
      ['ECONNREFUSED', /No hay un Postgres escuchando en localhost:5432/],
      ['ENOTFOUND', /No se encontró el servidor «localhost»/],
      ['42501', /no tiene permiso .*Usa el usuario postgres/],
      ['28000', /no puede entrar a Postgres/],
    ]
    for (const [codigo, esperado] of casos) {
      const mensaje = explicarErrorDeBase(conCodigo(codigo), URL_LOCAL)
      expect(mensaje, codigo).toMatch(esperado)
      expect(mensaje, codigo).not.toMatch(/s3cr/)
    }
  })

  test('sin DATABASE_URL (PGlite) o con un error que no es de conexión, no se traduce', () => {
    expect(explicarErrorDeBase(conCodigo('28P01'), null)).toBeNull()
    expect(explicarErrorDeBase(conCodigo('42P01'), URL_LOCAL)).toBeNull()
    expect(explicarErrorDeBase(new Error('otra cosa'), URL_LOCAL)).toBeNull()
  })

  test('una URL mal escrita lo dice y explica cómo escribir la clave', () => {
    expect(explicarErrorDeBase(conCodigo('ERR_INVALID_URL'), 'postgresql://postgres:a#b@localhost:5432/grimorio')).toMatch(/%23/)
    expect(explicarErrorDeBase(new Error('x'), 'esto no es una url')).toMatch(/no es una dirección válida/)
  })

  test('el error real de un puerto sin Postgres se reconoce', async () => {
    for (const url of ['postgresql://postgres:x@127.0.0.1:1/grimorio', 'postgresql://postgres:x@localhost:1/grimorio']) {
      const error = await abrirPg(url).then(
        () => null,
        (e: unknown) => e,
      )
      expect(error).not.toBeNull()
      expect(explicarErrorDeBase(error, url)).toMatch(/No hay un Postgres escuchando en (127\.0\.0\.1|localhost):1/)
    }
  })
})
