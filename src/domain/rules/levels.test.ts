import { describe, expect, test } from 'vitest'
import { reminiscencia } from '../presets/reminiscencia'
import { configMinima } from './__fixtures__/config-minima'
import { nivelPorXp, progresoNivel, xpParaNivel } from './levels'

describe('niveles con XP incremental (Excel)', () => {
  test.each([
    [0, 1], [899, 1], [900, 2], [2699, 2], [2700, 3], [17750, 5], [22999, 5],
    [23000, 6], [341999, 19], [342000, 20], [999999, 20],
  ])('%i de XP es nivel %i', (xp, nivel) => {
    expect(nivelPorXp(reminiscencia, xp)).toBe(nivel)
  })

  test('la XP para cada nivel es acumulada', () => {
    expect(xpParaNivel(reminiscencia, 1)).toBe(0)
    expect(xpParaNivel(reminiscencia, 5)).toBe(14000)
    expect(xpParaNivel(reminiscencia, 20)).toBe(342000)
  })

  test('el progreso de Sebastián (17.750 XP)', () => {
    const p = progresoNivel(reminiscencia, 17750)
    expect(p).toMatchObject({ nivel: 5, desde: 14000, hasta: 23000, faltan: 5250 })
    expect(p.fraccion).toBeCloseTo(0.4167, 3)
  })

  test('en el nivel máximo no hay siguiente nivel', () => {
    expect(progresoNivel(reminiscencia, 400000)).toMatchObject({ nivel: 20, hasta: null, faltan: null, fraccion: 1 })
  })
})

describe('niveles con XP lineal', () => {
  const lineal = { ...configMinima(), xp: { mode: 'linear' as const, perLevel: 1000 } }

  test('cada nivel cuesta lo mismo', () => {
    expect(xpParaNivel(lineal, 3)).toBe(2000)
    expect(nivelPorXp(lineal, 999)).toBe(1)
    expect(nivelPorXp(lineal, 2500)).toBe(3)
    expect(nivelPorXp(lineal, 99999)).toBe(3)
  })
})
