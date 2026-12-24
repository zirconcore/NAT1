import { describe, expect, test } from 'vitest'
import { arbolEvoluciones, bonosPasivos, efectosPorResultado, formaCiclo } from './habilidades'

const furia = {
  kind: 'activa' as const,
  activation_min: 10,
  effects: [],
  outcomes: [
    { from: 10, to: 14, effects: [{ type: 'buff' as const, target: 'stat:fuerza', amount: { fixed: 2 }, turns: { fixed: 2 } }] },
    { from: 20, to: 20, effects: [{ type: 'remove_condition' as const, conditions: ['asustado'] }] },
  ],
}

describe('habilidades', () => {
  test('la fila de resultados decide los efectos; bajo el mínimo no se activa', () => {
    expect(efectosPorResultado(furia, 7)).toEqual({ activa: false, efectos: [], fila: null })
    expect(efectosPorResultado(furia, 12).fila).toBe(0)
    expect(efectosPorResultado(furia, 20).fila).toBe(1)
    // 15–19 no tiene fila: usa los efectos generales (ninguno).
    expect(efectosPorResultado(furia, 16)).toEqual({ activa: true, efectos: [], fila: null })
  })

  test('las pasivas suman sus buffos fijos y sin duración', () => {
    const agil = { kind: 'pasiva' as const, activation_min: 1, outcomes: [], effects: [{ type: 'buff' as const, target: 'stat:destreza', amount: { fixed: 1 }, turns: null }] }
    const raro = { ...agil, effects: [{ type: 'buff' as const, target: 'stat:destreza', amount: { dice: '1d4' }, turns: null }] }
    expect(bonosPasivos([agil, agil, raro, { ...furia }])).toEqual({ 'stat:destreza': 2 })
  })

  test('las evoluciones no pueden formar ciclos y se dibujan en árbol', () => {
    const ev = [
      { from_skill: 'a', to_skill: 'b' },
      { from_skill: 'b', to_skill: 'c' },
      { from_skill: 'x', to_skill: 'c' },
    ]
    expect(formaCiclo(ev, 'c', 'a')).toBe(true)
    expect(formaCiclo(ev, 'a', 'c')).toBe(false)
    expect(formaCiclo(ev, 'a', 'a')).toBe(true)
    const skills = ['a', 'b', 'c', 'x', 'y'].map((id) => ({ id }))
    const arbol = arbolEvoluciones(skills, ev)
    expect(arbol.raices.map((s) => s.id)).toEqual(['a', 'x'])
    expect(arbol.sueltas.map((s) => s.id)).toEqual(['y'])
    expect(arbol.hijos('b').map((s) => s.id)).toEqual(['c'])
  })
})
