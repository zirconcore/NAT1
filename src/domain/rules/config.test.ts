import { describe, expect, test } from 'vitest'
import { configMinima } from './__fixtures__/config-minima'
import { parseTemplateConfig } from './config'

const mensajes = (input: unknown) => {
  const r = parseTemplateConfig(input)
  return r.ok ? [] : r.errors.map((e) => e.message)
}

describe('parseTemplateConfig', () => {
  test('acepta una configuración válida', () => {
    const r = parseTemplateConfig(configMinima())
    expect(r.ok).toBe(true)
  })

  test('rechaza una versión desconocida', () => {
    expect(parseTemplateConfig({ ...configMinima(), version: 3 }).ok).toBe(false)
  })

  test('exige 2 secundarias para cada principal', () => {
    const c = configMinima()
    if (!c.secondaryStats.enabled) throw new Error('fixture')
    delete c.secondaryStats.map.mente
    expect(mensajes(c)).toContain('Faltan las 2 secundarias de Mente')
  })

  test('el armor class solo usa estadísticas principales', () => {
    const c = configMinima()
    c.armorClass[0]!.stats = ['magia']
    expect(mensajes(c)).toContain('"magia" no es una estadística principal')
  })

  test('la XP incremental debe existir y crecer en cada nivel', () => {
    const faltante = configMinima()
    faltante.xp = { mode: 'incremental', thresholds: { '2': 100 } }
    expect(mensajes(faltante)).toContain('Falta la XP del nivel 3')

    const plana = configMinima()
    plana.xp = { mode: 'incremental', thresholds: { '2': 100, '3': 100 } }
    expect(mensajes(plana)).toContain('La XP del nivel 3 debe ser mayor que la del nivel 2')
  })

  test('los tramos de competencia cubren cada nivel una sola vez', () => {
    const hueco = configMinima()
    hueco.proficiency = { mode: 'auto_threshold', threshold: 14, byLevel: [{ from: 1, to: 2, bonus: 2 }] }
    expect(mensajes(hueco)).toContain('Ningún tramo de competencia cubre el nivel 3')

    const cruce = configMinima()
    cruce.proficiency = {
      mode: 'by_choice',
      byLevel: [{ from: 1, to: 2, bonus: 2 }, { from: 2, to: 3, bonus: 3 }],
    }
    expect(mensajes(cruce)).toContain('Varios tramos de competencia cubren el nivel 2')
  })

  test('no permite claves de estadística repetidas', () => {
    const c = configMinima()
    if (!c.secondaryStats.enabled) throw new Error('fixture')
    c.secondaryStats.map.fuerza = [{ key: 'fuerza', name: 'Otra', abbr: 'OTR' }, { key: 'potencia', name: 'Potencia', abbr: 'POT' }]
    expect(mensajes(c)).toContain('La clave "fuerza" está repetida')
  })

  test('los rangos de bonificador personalizados no se cruzan', () => {
    const c = configMinima()
    c.modifier = { preset: 'custom', ranges: [{ from: 1, to: 10, mod: 0 }, { from: 8, to: 20, mod: 2 }] }
    expect(mensajes(c)).toContain('Los rangos 1–10 y 8–20 se cruzan')
  })

  test('cada error trae la ruta del campo', () => {
    const c = configMinima()
    c.armorClass[0]!.stats = ['magia']
    const r = parseTemplateConfig(c)
    expect(r.ok ? [] : r.errors.map((e) => e.path)).toContain('armorClass.0.stats.0')
  })
})

describe('versión 2 de la configuración', () => {
  test('migra una v1: abreviaturas, paleta con nombre, categorías, estados y moneda', async () => {
    const { migrarConfig, parseTemplateConfig } = await import('./config')
    const v1 = {
      ...configMinima(),
      version: 1,
      palette: undefined,
      itemCategories: undefined,
      conditions: undefined,
      currency: undefined,
      resources: [
        { key: 'vida', name: 'Vida', base: 20, spentLabel: 'Daño', color: 'vida' },
        { key: 'cordura', name: 'Cordura', base: 5, spentLabel: 'Perdida', color: 'otro' },
      ],
      secondaryStats: { enabled: true, map: { fuerza: [{ key: 'estamina', name: 'Estamina' }, { key: 'potencia', name: 'Potencia' }], mente: [{ key: 'memoria', name: 'Memoria' }, { key: 'astucia', name: 'Astucia' }] } },
    }
    const r = parseTemplateConfig(v1)
    if (!r.ok) throw new Error(JSON.stringify(r.errors))
    const c = r.config
    expect(c.version).toBe(2)
    expect(c.secondaryStats.enabled && c.secondaryStats.map.fuerza?.[0].abbr).toBe('EST')
    expect(c.resources.map((x) => x.color)).toEqual(['rojo', 'lima'])
    expect(c.palette.find((p) => p.key === 'lima')?.name).toBe('Lima')
    expect(c.itemCategories).toHaveLength(18)
    expect(c.conditions.find((e) => e.key === 'envenenado')?.perTurn).toEqual({ resource: 'vida', amount: -2 })
    expect(c.currency.map((m) => m.value)).toEqual([100, 10, 1])
    // Una v2 no se toca.
    expect(migrarConfig(c)).toBe(c)
  })

  test('valida la moneda, la paleta y los estados', () => {
    const c = configMinima()
    expect(mensajes({ ...c, currency: [{ key: 'oro', name: 'Oro', abbr: 'o', value: 10 }] })).toContain('Una denominación debe valer 1 (la más pequeña)')
    expect(mensajes({ ...c, resources: [{ ...c.resources[0]!, color: 'fucsia' }] })).toContain('Elige un color de la paleta para Vida')
    expect(mensajes({ ...c, conditions: [{ key: 'x', name: 'X', description: '', color: '#ffffff', perTurn: { resource: 'mana', amount: -1 } }] })).toContain('X: ese recurso no existe')
  })
})
