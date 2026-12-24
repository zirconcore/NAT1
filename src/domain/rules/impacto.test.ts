import { describe, expect, test } from 'vitest'
import { reminiscencia } from '@/domain/presets/reminiscencia'
import { impactoCambioReglas, type PersonajeImpacto } from './impacto'

const todo12 = () => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}
const lira: PersonajeImpacto = { nombre: 'Lira', status: 'approved', xp: 17750, base: todo12(), equipados: [{ slot: 'casco', nombre: 'Casco viejo' }] }

describe('impacto de cambiar las reglas', () => {
  test('sin cambios no hay nada que avisar', () => {
    expect(impactoCambioReglas(reminiscencia, reminiscencia, [lira])).toEqual([])
  })

  test('avisa ranuras que desaparecen, reparto que deja de cumplir y cambios de nivel', () => {
    const nuevo = {
      ...reminiscencia,
      equipmentSlots: reminiscencia.equipmentSlots.filter((s) => s.key !== 'casco'),
      pointsTotal: reminiscencia.pointsTotal + 6,
      xp: { mode: 'linear' as const, perLevel: 1000 },
    }
    const avisos = impactoCambioReglas(reminiscencia, nuevo, [lira, { ...lira, nombre: 'Borrador', status: 'draft' }])
    expect(avisos).toContain('Lira: «Casco viejo» vuelve al inventario porque la ranura Casco ya no existe.')
    expect(avisos).toContain('Lira queda «por ajustar»: conserva sus puntos, pero su reparto ya no cumple las reglas.')
    expect(avisos.some((a) => a.startsWith('Lira pasa del nivel 5 al'))).toBe(true)
    // Los borradores no cuentan: se crean con las reglas nuevas.
    expect(avisos.some((a) => a.includes('Borrador'))).toBe(false)
  })

  test('cambiar la tabla de bonificador recalcula todas las hojas', () => {
    const nuevo = { ...reminiscencia, modifier: { preset: 'dnd' as const } }
    expect(impactoCambioReglas({ ...reminiscencia, modifier: { preset: 'custom', ranges: [{ from: 1, to: 99, mod: 0 }] } }, nuevo, [lira])).toEqual([
      'Se recalculan todas las hojas: cambió la tabla de bonificador.',
    ])
  })
})
