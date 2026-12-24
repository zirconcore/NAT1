import { expect, test } from 'vitest'
import { fuerzaClave, validarRegistro } from './schemas'

test('valida el registro campo por campo (sin celular)', () => {
  const ok = { firstName: 'Ana', lastName: 'Ríos', nickname: 'Ana_1', email: 'ana@example.com', password: 'clave-segura', privacidad: true }
  expect(validarRegistro(ok)).toEqual({})
  expect(Object.keys(validarRegistro({ ...ok, nickname: 'a', email: 'x', password: 'corta', privacidad: false })).sort()).toEqual([
    'email',
    'nickname',
    'password',
    'privacidad',
  ])
  expect(fuerzaClave('corta').nivel).toBeLessThanOrEqual(1)
  expect(fuerzaClave('Una-Clave-Muy-Larga-2026').nivel).toBe(4)
})
