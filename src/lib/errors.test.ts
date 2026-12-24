import { expect, test } from 'vitest'
import { AuthError, DbError } from '@/data/db'
import { mensajeDeError } from './errors'

test('traduce claves de RPC, RLS, Auth y red, y nunca muestra el mensaje crudo', () => {
  expect(mensajeDeError(new DbError('P0001', 'CODE_NOT_FOUND'))).toBe('No hay ninguna mesa con ese código.')
  expect(mensajeDeError(new DbError('42501', 'new row violates row-level security policy'))).toBe('No tienes permiso para esto.')
  expect(mensajeDeError(new AuthError('OTP_EXPIRED'))).toBe('El código venció. Pide uno nuevo.')
  expect(mensajeDeError(new TypeError('Failed to fetch'))).toMatch(/conexión/)
  expect(mensajeDeError(new Error('stack trace interno'))).toBe('Algo salió mal. Inténtalo de nuevo.')
})
