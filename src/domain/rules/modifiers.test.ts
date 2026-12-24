import { describe, expect, test } from 'vitest'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { configMinima } from './__fixtures__/config-minima'
import { aplicaCompetencia, bonificador, competencia } from './modifiers'

describe('bonificador estilo D&D (columna H del Excel)', () => {
  test.each([
    [1, -5], [2, -4], [3, -4], [4, -3], [5, -3], [6, -2], [7, -2], [8, -1], [9, -1], [10, 0], [11, 0],
    [12, 1], [13, 1], [14, 2], [15, 2], [16, 3], [17, 3], [18, 4], [19, 4], [20, 5], [21, 5], [22, 6],
    [23, 6], [24, 7], [25, 7], [26, 8], [27, 8], [28, 9], [29, 9], [30, 10], [31, 10], [40, 10],
  ])('%i puntos dan %i', (puntos, mod) => {
    expect(bonificador(reminiscencia, puntos)).toBe(mod)
  })
})

describe('bonificador con rangos personalizados', () => {
  const c = {
    ...configMinima(),
    modifier: {
      preset: 'custom' as const,
      ranges: [{ from: 1, to: 5, mod: -2 }, { from: 6, to: 10, mod: 0 }, { from: 11, to: 20, mod: 3 }],
    },
  }
  test.each([[0, -2], [3, -2], [8, 0], [15, 3], [25, 3]])('%i puntos dan %i', (puntos, mod) => {
    expect(bonificador(c, puntos)).toBe(mod)
  })
})

describe('competencia por nivel', () => {
  test.each([[1, 2], [4, 2], [5, 4], [8, 4], [9, 6], [12, 6], [13, 8], [16, 8], [17, 10], [20, 10]])(
    'Reminiscencia nivel %i da +%i',
    (nivel, bono) => expect(competencia(reminiscencia, nivel)).toBe(bono),
  )
  test.each([[1, 2], [5, 3], [9, 4], [13, 5], [17, 6]])('5e nivel %i da +%i', (nivel, bono) =>
    expect(competencia(dnd5e, nivel)).toBe(bono),
  )
})

describe('cuándo aplica la competencia a una estadística', () => {
  test('Reminiscencia: desde base 14', () => {
    expect(aplicaCompetencia(reminiscencia, 13)).toBe(false)
    expect(aplicaCompetencia(reminiscencia, 14)).toBe(true)
  })
  test('5e: nunca a las características, solo a lo marcado', () => {
    expect(aplicaCompetencia(dnd5e, 18)).toBe(false)
  })
})
