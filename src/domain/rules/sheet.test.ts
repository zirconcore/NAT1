import { describe, expect, test } from 'vitest'
import { sebastianDemo, sebastianExcel } from '../fixtures/personajes'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { formatoAC } from './format'
import { calcularHoja, type EstadoPersonaje } from './sheet'

const con = (cambios: Partial<EstadoPersonaje>): EstadoPersonaje => ({ ...sebastianExcel, ...cambios })
const principal = (h: ReturnType<typeof calcularHoja>, key: string) => h.principales.find((p) => p.key === key)!
const ac = (h: ReturnType<typeof calcularHoja>, key: string) => h.ac.find((a) => a.key === key)!

describe('caso de referencia del Excel (spec §9.2)', () => {
  const h = calcularHoja(reminiscencia, sebastianExcel)

  test('nivel 5 y competencia +4', () => {
    expect(h.progreso.nivel).toBe(5)
    expect(h.competencia).toBe(4)
  })

  test('las 18 estadísticas dan +1 y ninguna recibe competencia', () => {
    const lineas = h.principales.flatMap((p) => [p, ...p.secundarias])
    expect(lineas).toHaveLength(18)
    for (const l of lineas) {
      expect(l).toMatchObject({ base: 12, bonificador: 1, competencia: 0, equipo: 0, buff: 0, sumaAlDado: 1 })
    }
  })

  test('Bloqueo 11, Esquivar 11 y Ataque d20 + 2', () => {
    expect(ac(h, 'bloqueo').total).toBe(11)
    expect(ac(h, 'esquivar').total).toBe(11)
    expect(formatoAC(ac(h, 'ataque'))).toBe('d20 + 2')
  })

  test('vida, maná y cordura en 20 / 20', () => {
    expect(h.recursos.map((r) => [r.key, r.actual, r.max])).toEqual([
      ['vida', 20, 20], ['mana', 20, 20], ['cordura', 20, 20],
    ])
  })
})

describe('reglas adicionales', () => {
  test('Destreza 14 en nivel 5 suma la competencia: +2 + 4 = 6', () => {
    const h = calcularHoja(reminiscencia, con({ base: { ...sebastianExcel.base, destreza: 14 } }))
    expect(principal(h, 'destreza')).toMatchObject({ bonificador: 2, competencia: 4, sumaAlDado: 6 })
    expect(ac(h, 'esquivar').total).toBe(16)
  })

  test('un ítem equipado suma a la estadística y a lo que depende de ella', () => {
    const h = calcularHoja(reminiscencia, con({ equipados: [{ slot: 'arma_principal', modifiers: [{ target: 'stat:fuerza', value: 2 }] }] }))
    expect(principal(h, 'fuerza')).toMatchObject({ equipo: 2, sumaAlDado: 3 })
    expect(formatoAC(ac(h, 'ataque'))).toBe('d20 + 4')
  })

  test('la mochila no da bonos aunque el ítem traiga modificadores', () => {
    const h = calcularHoja(reminiscencia, con({ equipados: [{ slot: 'mochila', modifiers: [{ target: 'stat:fuerza', value: 5 }] }] }))
    expect(principal(h, 'fuerza').sumaAlDado).toBe(1)
  })

  test('el máximo de un recurso usa el ajuste del máster más los ítems', () => {
    const h = calcularHoja(reminiscencia, con({
      maximos: { vida: 25 },
      equipados: [{ slot: 'pechera', modifiers: [{ target: 'resource:vida', value: 5 }] }],
      gastos: { vida: 7 },
    }))
    expect(h.recursos[0]).toMatchObject({ key: 'vida', max: 30, gastado: 7, actual: 23 })
  })

  test('los buffs suman a estadísticas y a la armor class', () => {
    const h = calcularHoja(reminiscencia, con({ buffs: { 'stat:fuerza': 1, 'ac:esquivar': 2 } }))
    expect(principal(h, 'fuerza')).toMatchObject({ buff: 1, sumaAlDado: 2 })
    expect(ac(h, 'esquivar').total).toBe(13)
  })

  test('5e: competencia solo en lo marcado y en los ataques', () => {
    const h = calcularHoja(dnd5e, {
      xp: 0,
      base: { fuerza: 15, destreza: 10, constitucion: 10, inteligencia: 10, sabiduria: 10, carisma: 10 },
      equipados: [],
      buffs: {},
      gastos: {},
      maximos: {},
      habilidadesSecundarias: [
        { key: 'atletismo', name: 'Atletismo', stat: 'fuerza', proficient: true, extraBonus: 0 },
        { key: 'salvacion_fuerza', name: 'Salvación de Fuerza', stat: 'fuerza', proficient: false, extraBonus: 0 },
      ],
    })
    expect(principal(h, 'fuerza')).toMatchObject({ bonificador: 2, competencia: 0, sumaAlDado: 2 })
    expect(h.habilidadesSecundarias.map((x) => x.total)).toEqual([4, 2])
    expect(ac(h, 'ca').total).toBe(10)
    expect(formatoAC(ac(h, 'ataque_cac'))).toBe('d20 + 4')
  })

  test('una habilidad secundaria libre usa solo su bono extra', () => {
    const h = calcularHoja(reminiscencia, con({
      habilidadesSecundarias: [{ key: null, name: 'Herrería', stat: null, proficient: false, extraBonus: 2 }],
    }))
    expect(h.habilidadesSecundarias[0]).toMatchObject({ name: 'Herrería', total: 2 })
  })
})

describe('el Sebastián de los mockups', () => {
  const h = calcularHoja(reminiscencia, sebastianDemo)

  test('coincide con lo que muestra el diseño Forja', () => {
    expect(h.principales.map((p) => [p.abbr, p.sumaAlDado])).toEqual([
      ['FUE', 3], ['DES', 6], ['CON', 1], ['INT', 0], ['SAB', 1], ['APA', 1],
    ])
    expect(principal(h, 'inteligencia').secundarias.map((s) => s.sumaAlDado)).toEqual([1, -1])
    expect(h.ac.map(formatoAC)).toEqual(['12', '16', 'd20 + 9'])
    expect(h.recursos.map((r) => `${r.actual} / ${r.max}`)).toEqual(['14 / 20', '12 / 20', '18 / 20'])
  })
})
