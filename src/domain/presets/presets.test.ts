import { describe, expect, test } from 'vitest'
import { parseTemplateConfig } from '../rules/config'
import { dnd5e } from './dnd5e'
import { PRESETS } from './index'
import { reminiscencia } from './reminiscencia'

describe('presets', () => {
  test.each(Object.entries(PRESETS))('%s es una configuración válida', (_id, preset) => {
    const r = parseTemplateConfig(preset.config)
    expect(r.ok ? [] : r.errors).toEqual([])
  })

  test('Reminiscencia copia la tabla de XP del Excel', () => {
    expect(reminiscencia.xp).toEqual({
      mode: 'incremental',
      thresholds: {
        '2': 900, '3': 2700, '4': 6500, '5': 14000, '6': 23000, '7': 34000, '8': 48000, '9': 64000,
        '10': 85000, '11': 101000, '12': 122000, '13': 137000, '14': 157000, '15': 177000,
        '16': 202000, '17': 232000, '18': 262000, '19': 302000, '20': 342000,
      },
    })
  })

  test('Reminiscencia tiene 6 principales que suman 72 y 12 secundarias', () => {
    expect(reminiscencia.primaryStats.map((s) => s.abbr)).toEqual(['FUE', 'DES', 'CON', 'INT', 'SAB', 'APA'])
    expect(reminiscencia.pointsTotal).toBe(72)
    expect(reminiscencia.secondaryStats.enabled && Object.values(reminiscencia.secondaryStats.map).flat()).toHaveLength(12)
  })

  test('Reminiscencia tiene 15 ranuras y la mochila no da bonos', () => {
    expect(reminiscencia.equipmentSlots).toHaveLength(15)
    expect(reminiscencia.equipmentSlots.find((s) => s.key === 'mochila')?.allowsModifiers).toBe(false)
  })

  test('Reminiscencia activa negocio al 30 % y la mejora a los 10 veintes', () => {
    expect(reminiscencia.modules.business).toEqual({ enabled: true, feePercent: 30, feeName: 'Susurradores' })
    expect(reminiscencia.modules.skillImprovement).toEqual({ enabled: true, twentiesNeeded: 10 })
  })

  test('DnD 5e trae 18 habilidades y 6 salvaciones, sin secundarias de puntos', () => {
    expect(dnd5e.secondaryStats.enabled).toBe(false)
    expect(dnd5e.secondarySkills.mode === 'predefined' && dnd5e.secondarySkills.list).toHaveLength(24)
    expect(dnd5e.xp.mode === 'incremental' && dnd5e.xp.thresholds['20']).toBe(355000)
    expect(dnd5e.creationRange).toEqual({ min: 8, max: 15 })
  })
})
