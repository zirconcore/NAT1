import { expect, test } from 'vitest'
import { parseTemplateConfig } from '@/domain/rules/config'
import { personalizada, reminiscencia } from '@/domain/presets'
import { calcularHoja } from '@/domain/rules/sheet'
import { activarSecundarias, agregarPrincipal, claveUnica, mover, personajeDeEjemplo, quitarPrincipal, slug, umbralesIncrementales } from './editar'

test('slug y claves únicas', () => {
  expect(slug('Fuerza de voluntad')).toBe('fuerza_de_voluntad')
  expect(slug('Ñandú Óptico')).toBe('nandu_optico')
  expect(slug('3 cabezas')).toBe('k_3_cabezas')
  expect(claveUnica('Fuerza', ['fuerza', 'fuerza_2'])).toBe('fuerza_3')
})

test('agregar y quitar principales mantiene la configuración válida', () => {
  let c = activarSecundarias(personalizada, true)
  expect(parseTemplateConfig(c).ok).toBe(true)
  c = agregarPrincipal(c, 'Suerte')
  expect(c.primaryStats.at(-1)).toEqual({ key: 'suerte', name: 'Suerte', abbr: 'SUE' })
  expect(parseTemplateConfig(c).ok).toBe(true)
  c = quitarPrincipal(c, 'destreza')
  expect(c.armorClass[0]?.stats).toEqual([])
  expect(parseTemplateConfig(c).ok).toBe(true)
  expect(parseTemplateConfig(quitarPrincipal(reminiscencia, 'fuerza')).ok).toBe(true)
})

test('mover, umbrales y hoja de ejemplo', () => {
  expect(mover(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
  expect(mover(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  const inc = { ...personalizada, xp: { mode: 'incremental' as const, thresholds: umbralesIncrementales(personalizada) } }
  expect(parseTemplateConfig(inc).ok).toBe(true)
  const hoja = calcularHoja(reminiscencia, personajeDeEjemplo(reminiscencia))
  expect(hoja.principales.map((p) => p.base)).toEqual([12, 12, 12, 12, 12, 12])
})
