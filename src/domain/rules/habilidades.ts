import type { EfectoSpec } from './efectos'

type SkillReglas = { kind: 'activa' | 'pasiva'; activation_min: number; effects: EfectoSpec[]; outcomes: { from: number; to: number; effects: EfectoSpec[] }[] }

/** Los efectos que se aplican con un total: la fila de resultados que lo cubre o los generales. */
export function efectosPorResultado(s: SkillReglas, total: number): { activa: boolean; efectos: EfectoSpec[]; fila: number | null } {
  if (total < s.activation_min) return { activa: false, efectos: [], fila: null }
  const i = s.outcomes.findIndex((o) => o.from <= total && total <= (o.to ?? o.from))
  return { activa: true, efectos: i >= 0 ? (s.outcomes[i]?.effects ?? []) : s.effects, fila: i >= 0 ? i : null }
}

/**
 * Bonos de las pasivas (objetivo 24): «DES +1» se suma sola a la hoja mientras el personaje la
 * tenga. Solo cuentan los buffos con cantidad fija y sin duración.
 */
export function bonosPasivos(skills: readonly SkillReglas[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of skills) {
    if (s.kind !== 'pasiva') continue
    for (const e of s.effects) {
      if (e.type !== 'buff' || !('fixed' in e.amount) || e.turns !== null || e.untilCombatEnd) continue
      out[e.target] = (out[e.target] ?? 0) + e.amount.fixed
    }
  }
  return out
}

/** ¿Agregar from → to formaría un ciclo? Espejo del trigger de skill_evolutions. */
export function formaCiclo(evoluciones: readonly { from_skill: string; to_skill: string }[], from: string, to: string): boolean {
  if (from === to) return true
  const vistos = new Set<string>()
  const pila = [to]
  while (pila.length > 0) {
    const s = pila.pop() as string
    if (s === from) return true
    if (vistos.has(s)) continue
    vistos.add(s)
    for (const e of evoluciones) if (e.from_skill === s) pila.push(e.to_skill)
  }
  return false
}

/** Árbol de evoluciones: raíces (no evolucionan de nada) y sus ramas. */
export function arbolEvoluciones<T extends { id: string }>(skills: readonly T[], evoluciones: readonly { from_skill: string; to_skill: string }[]) {
  const destinos = new Set(evoluciones.map((e) => e.to_skill))
  const hijos = (id: string) => evoluciones.filter((e) => e.from_skill === id).map((e) => skills.find((s) => s.id === e.to_skill)).filter((s): s is T => Boolean(s))
  return { raices: skills.filter((s) => !destinos.has(s.id) && evoluciones.some((e) => e.from_skill === s.id)), sueltas: skills.filter((s) => !destinos.has(s.id) && !evoluciones.some((e) => e.from_skill === s.id)), hijos }
}
