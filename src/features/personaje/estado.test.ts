import { expect, test } from 'vitest'
import { reminiscencia } from '@/domain/presets'
import type { Holding, Item, Personaje } from '@/data/api'
import { hojaDe } from './estado'

test('las filas de la base producen la hoja del Excel (FUE 3, Ataque d20 + 4, nivel 5, Vida 15/20)', () => {
  const base: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) base[p.key] = 12
  const pj = { id: 'p', base_stats: base, buffs: {}, resource_spent: { vida: 5 }, resource_overrides: {} } as unknown as Personaje
  const espada = { id: 'i', slot: 'arma_principal', modifiers: [{ target: 'stat:fuerza', value: 2 }] } as unknown as Item
  const enInventario = { id: 'h2', item_id: 'i', location: 'inventario', slot: null } as unknown as Holding
  const equipada = { id: 'h1', item_id: 'i', location: 'equipado', slot: 'arma_principal' } as unknown as Holding
  const hoja = hojaDe(reminiscencia, { pj, xp: 17750, holdings: [equipada, enInventario], items: [espada], secundarias: [] })
  expect(hoja.progreso.nivel).toBe(5)
  expect(hoja.principales.find((p) => p.key === 'fuerza')?.sumaAlDado).toBe(3)
  expect(hoja.ac.find((a) => a.key === 'ataque')?.total).toBe(4)
  expect(hoja.recursos.find((r) => r.key === 'vida')).toMatchObject({ actual: 15, max: 20 })
})
