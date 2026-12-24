import { describe, expect, test } from 'vitest'
import { configMinima } from './__fixtures__/config-minima'
import { describirEfecto, etiquetaEfecto, parseDados, rangoDados, resolverEfecto, tiradasNecesarias } from './efectos'
import { necesitaDesempate, ordenarIniciativa, pendientes, type Participante } from './turnos'

const p = (id: string, initiative: number | null, tiebreak: number[] = []): Participante => ({ id, name: id, initiative, tiebreak })

describe('orden de iniciativa', () => {
  test('de mayor a menor, y sin tirar al final', () => {
    expect(ordenarIniciativa([p('a', 5), p('b', null), p('c', 18), p('d', 12)]).map((x) => x.id)).toEqual(['c', 'd', 'a', 'b'])
  })

  test('los empatados tiran otro d20, y se repite si vuelven a empatar', () => {
    let lista = [p('ana', 15), p('orco', 15), p('beto', 10)]
    expect(pendientes(lista).empates.map((x) => x.id)).toEqual(['ana', 'orco'])
    lista = [p('ana', 15, [12]), p('orco', 15), p('beto', 10)]
    // Ana ya tiró; falta el orco.
    expect(pendientes(lista).empates.map((x) => x.id)).toEqual(['orco'])
    lista = [p('ana', 15, [12]), p('orco', 15, [12]), p('beto', 10)]
    expect(pendientes(lista).empates.map((x) => x.id)).toEqual(['ana', 'orco'])
    lista = [p('ana', 15, [12, 3]), p('orco', 15, [12, 17]), p('beto', 10)]
    expect(pendientes(lista).empates).toEqual([])
    expect(ordenarIniciativa(lista).map((x) => x.id)).toEqual(['orco', 'ana', 'beto'])
  })

  test('nadie sin iniciativa necesita desempate', () => {
    expect(necesitaDesempate(p('a', null), [p('a', null), p('b', null)])).toBe(false)
  })
})

describe('efectos', () => {
  const c = configMinima()
  test('parsea tiradas', () => {
    expect(parseDados('2d4+2')).toEqual({ n: 2, caras: 4, mas: 2 })
    expect(parseDados('d20')).toEqual({ n: 1, caras: 20, mas: 0 })
    expect(parseDados('3 d 6 - 1')).toEqual({ n: 3, caras: 6, mas: -1 })
    expect(parseDados('2d')).toBeNull()
    expect(parseDados('0d6')).toBeNull()
    expect(rangoDados({ n: 2, caras: 4, mas: 2 })).toEqual({ min: 4, max: 10 })
  })

  test('resuelve las tiradas y describe', () => {
    const spec = { type: 'buff' as const, target: 'stat:fuerza', amount: { dice: '1d4' }, turns: { fixed: 2 } }
    expect(tiradasNecesarias(spec)).toEqual([{ campo: 'amount', dice: '1d4' }])
    expect(resolverEfecto(spec, { amount: 3 })).toEqual({ type: 'buff', target: 'stat:fuerza', amount: 3, turns: 2, untilCombatEnd: undefined })
    expect(describirEfecto(c, spec)).toBe('FUE 1d4 · 2 turnos')
    expect(describirEfecto(c, { type: 'recover', resource: 'vida', amount: { dice: '2d4+2' } })).toBe('Recupera 2d4+2 de Vida')
    expect(describirEfecto(c, { type: 'remove_condition', conditions: ['envenenado', 'cegado'] })).toBe('Quita Envenenado, Cegado')
    expect(
      etiquetaEfecto(c, { id: 'e', character_id: 'x', npc_id: null, target: 'stat:fuerza', amount: 2, turns_left: 2, until_combat_end: false, source_kind: 'skill', source_label: 'Furia' }),
    ).toBe('FUE +2 · 2 turnos · por Furia')
  })
})
