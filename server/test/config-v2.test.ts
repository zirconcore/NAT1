// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { migrarConfig, parseTemplateConfig } from '@/domain/rules/config'
import { dnd5e } from '@/domain/presets'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let arnes: Arnes
beforeAll(async () => {
  arnes = await crearArnes()
})
afterAll(async () => {
  await arnes?.cerrar()
})

/** Una configuración como las que había guardadas antes de las modificaciones. */
const v1 = {
  version: 1,
  levels: { min: 1, max: 3 },
  xp: { mode: 'linear', perLevel: 100 },
  primaryStats: [
    { key: 'fuerza', name: 'Fuerza', abbr: 'FUE' },
    { key: 'mente', name: 'Mente', abbr: 'MEN' },
  ],
  pointsTotal: 20,
  creationRange: { min: 1, max: 20 },
  modifier: { preset: 'dnd' },
  proficiency: { mode: 'auto_threshold', threshold: 14, byLevel: [{ from: 1, to: 3, bonus: 2 }] },
  secondaryStats: {
    enabled: true,
    map: {
      fuerza: [{ key: 'estamina', name: 'Estamina' }, { key: 'musculatura', name: 'Musculatura' }],
      mente: [{ key: 'nandu', name: 'Ñandú' }, { key: 'astucia', name: 'Astucia', abbr: 'AST' }],
    },
  },
  armorClass: [{ key: 'bloqueo', name: 'Bloqueo', base: 10, stats: ['fuerza'], addProficiency: false }],
  resources: [
    { key: 'vida', name: 'Vida', base: 20, spentLabel: 'Daño sufrido', color: 'vida' },
    { key: 'cordura', name: 'Cordura', base: 5, spentLabel: 'Perdida', color: 'cordura' },
    { key: 'suerte', name: 'Suerte', base: 3, spentLabel: 'Usada', color: 'otro' },
  ],
  tiers: [
    { key: 'raro', name: 'Raro', color: '#EF6F6A' },
    { key: 'unico', name: 'Único', color: '#123456' },
  ],
  equipmentSlots: [{ key: 'arma', name: 'Arma', icon: 'arma', allowsModifiers: true }],
  secondarySkills: { mode: 'free' },
  modules: { chest: true, missions: true, weaknesses: true, business: { enabled: true, feePercent: 30, feeName: 'Comisión' }, skillImprovement: { enabled: false } },
  weightUnit: 'kg',
}

describe('configuración v2 en la base', () => {
  test('app_meta.config_v2 da lo mismo que migrarConfig del cliente, y el resultado es válido', async () => {
    const [fila] = await arnes.base.query<{ c: unknown }>('select app_meta.config_v2($1::jsonb) as c', [JSON.stringify(v1)])
    const ts = migrarConfig(v1)
    expect(fila?.c).toEqual(ts)
    const r = parseTemplateConfig(fila?.c)
    expect(r.ok).toBe(true)
    // Una v2 no se toca.
    const [otra] = await arnes.base.query<{ c: unknown }>('select app_meta.config_v2($1::jsonb) as c', [JSON.stringify(ts)])
    expect(otra?.c).toEqual(ts)
  })

  test('validate_config pide la v2 y una moneda que valga 1', async () => {
    const u = await usuarioListo(arnes)
    const { id } = await u.db.rpc<{ id: string }>('create_mesa', { p_name: 'Monedas' })
    const guardar = (config: unknown) => u.db.rpc('complete_setup', { p_mesa: id, p_config: config, p_template: null, p_save_as: null, p_base: 'dnd5e' })
    await expect(guardar(v1)).rejects.toMatchObject({ message: 'CONFIG_INVALID' })
    await expect(guardar({ ...dnd5e, currency: [{ key: 'oro', name: 'Oro', abbr: 'o', value: 10 }] })).rejects.toMatchObject({ message: 'CONFIG_INVALID' })
    await guardar(dnd5e)
    const [mesa] = await u.db.select<{ config: { version: number; currency: unknown[] } }>('mesas', { eq: { id } })
    expect(mesa?.config.version).toBe(2)
    expect(mesa?.config.currency).toHaveLength(3)
  })
})
