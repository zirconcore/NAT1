import type { TemplateConfig } from './config'
import { progresoNivel } from './levels'
import { validarPuntos } from './validation'

export type PersonajeImpacto = {
  nombre: string
  status: string
  xp: number
  base: Readonly<Record<string, number>>
  /** Lo equipado: ranura y nombre del objeto. */
  equipados: readonly { slot: string; nombre: string }[]
}

const claves = (lista: readonly { key: string }[]) => new Set(lista.map((x) => x.key))
const statKeys = (c: TemplateConfig) => {
  const s = new Set(c.primaryStats.map((p) => p.key))
  if (c.secondaryStats.enabled) for (const par of Object.values(c.secondaryStats.map)) for (const x of par) s.add(x.key)
  return s
}
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Qué pasa con los personajes si las reglas cambian de `viejo` a `nuevo` (objetivo 8). Es el
 * resumen que el máster ve antes de confirmar; la base aplica lo mismo en aplicar_cambio_reglas.
 */
export function impactoCambioReglas(viejo: TemplateConfig, nuevo: TemplateConfig, personajes: readonly PersonajeImpacto[]): string[] {
  const out: string[] = []
  const activos = personajes.filter((p) => p.status !== 'draft')

  const statsNuevas = statKeys(nuevo)
  for (const p of viejo.primaryStats) if (!statsNuevas.has(p.key)) out.push(`Se quita la estadística ${p.name}: los personajes conservan sus puntos, pero ya no cuentan.`)
  const recursosNuevos = claves(nuevo.resources)
  for (const r of viejo.resources) if (!recursosNuevos.has(r.key)) out.push(`Se quita el recurso ${r.name} de todas las hojas.`)

  const recalculo: string[] = []
  if (!igual(viejo.modifier, nuevo.modifier)) recalculo.push('la tabla de bonificador')
  if (!igual(viejo.proficiency, nuevo.proficiency)) recalculo.push('la competencia')
  if (!igual(viejo.armorClass, nuevo.armorClass)) recalculo.push('el armor class')
  if (!igual(viejo.resources.map((r) => [r.key, r.base]), nuevo.resources.map((r) => [r.key, r.base]))) recalculo.push('los recursos')
  if (recalculo.length > 0 && activos.length > 0) out.push(`Se recalculan todas las hojas: cambió ${recalculo.join(', ')}.`)

  const ranurasNuevas = claves(nuevo.equipmentSlots)
  const nombreRanura = new Map(viejo.equipmentSlots.map((s) => [s.key, s.name]))
  const repartoCambio =
    !igual([...statKeys(viejo)].sort(), [...statsNuevas].sort()) ||
    viejo.pointsTotal !== nuevo.pointsTotal ||
    !igual(viejo.creationRange, nuevo.creationRange) ||
    !igual(viejo.secondaryStats, nuevo.secondaryStats)

  for (const pj of activos) {
    const antes = progresoNivel(viejo, pj.xp).nivel
    const despues = progresoNivel(nuevo, pj.xp).nivel
    if (antes !== despues) out.push(`${pj.nombre} pasa del nivel ${antes} al ${despues}.`)
    for (const e of pj.equipados) {
      if (!ranurasNuevas.has(e.slot)) out.push(`${pj.nombre}: «${e.nombre}» vuelve al inventario porque la ranura ${nombreRanura.get(e.slot) ?? e.slot} ya no existe.`)
    }
    if (repartoCambio && validarPuntos(nuevo, pj.base).length > 0) out.push(`${pj.nombre} queda «por ajustar»: conserva sus puntos, pero su reparto ya no cumple las reglas.`)
  }
  return out
}
