import { expect, test } from 'vitest'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { calcularNegocio, pesoTotal } from './inventario'

test('pesoTotal suma cantidad × peso solo de la ubicación pedida', () => {
  const objetos = [
    { ubicacion: 'inventario' as const, cantidad: 2, peso: 1.5 },
    { ubicacion: 'inventario' as const, cantidad: 1, peso: 0.25 },
    { ubicacion: 'baul' as const, cantidad: 10, peso: 3 },
  ]
  expect(pesoTotal(objetos, 'inventario')).toBe(3.25)
  expect(pesoTotal(objetos, 'baul')).toBe(30)
  expect(pesoTotal(objetos, 'equipado')).toBe(0)
})

test('calcularNegocio redondea la comisión hacia abajo, como el Excel', () => {
  expect(calcularNegocio(reminiscencia, 100)).toEqual({ comision: 30, ganancia: 70, nombre: 'Susurradores' })
  expect(calcularNegocio(reminiscencia, 7)).toEqual({ comision: 2, ganancia: 5, nombre: 'Susurradores' })
})

test('calcularNegocio devuelve null si el módulo está apagado', () => {
  expect(calcularNegocio(dnd5e, 100)).toBeNull()
})
