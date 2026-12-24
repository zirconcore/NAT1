import { describe, expect, test } from 'vitest'
import { MONEDA_BASE } from './config'
import { configMinima } from './__fixtures__/config-minima'
import { aUnidadMinima, desglose, formatoMoneda, pagar } from './moneda'
import { tablaModificadores } from './modifiers'

const c = { currency: MONEDA_BASE }

describe('moneda en varias denominaciones', () => {
  test('desglosa de la mayor a la menor', () => {
    expect(desglose(c, 1234).map((p) => [p.key, p.cantidad])).toEqual([
      ['oro', 12],
      ['plata', 3],
      ['cobre', 4],
    ])
  })

  test('el cambio se da solo: pagar 3 plata con 1 oro deja 7 plata', () => {
    const saldo = aUnidadMinima(c, { oro: 1 })
    expect(formatoMoneda(c, saldo - aUnidadMinima(c, { plata: 3 }))).toBe('7 plata')
    expect(pagar(c, saldo, 30)?.find((p) => p.key === 'plata')?.cantidad).toBe(7)
    expect(pagar(c, saldo, 101)).toBeNull()
  })

  test('formato largo y corto, vacío y negativo', () => {
    expect(formatoMoneda(c, 1203)).toBe('12 oro · 3 cobre')
    expect(formatoMoneda(c, 1203, true)).toBe('12o 3c')
    expect(formatoMoneda(c, 0)).toBe('0 cobre')
    expect(formatoMoneda(c, -15)).toBe('−1 plata · 5 cobre')
  })
})

describe('tabla de modificadores 1–30', () => {
  test('con D&D se calcula sola', () => {
    const t = tablaModificadores(configMinima())
    expect(t).toHaveLength(30)
    expect(t[0]).toEqual({ puntos: 1, mod: -5 })
    expect(t[9]).toEqual({ puntos: 10, mod: 0 })
    expect(t[29]).toEqual({ puntos: 30, mod: 10 })
  })

  test('con rangos marca los huecos', () => {
    const cfg = { ...configMinima(), modifier: { preset: 'custom' as const, ranges: [{ from: 1, to: 9, mod: -1 }, { from: 12, to: 30, mod: 1 }] } }
    const t = tablaModificadores(cfg)
    expect(t.filter((x) => x.mod === null).map((x) => x.puntos)).toEqual([10, 11])
  })
})
