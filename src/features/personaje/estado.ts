import type { ConjuntoItems, Habilidad, HabilidadPj, Holding, Item, Personaje, Secundaria } from '@/data/api'
import { bonosPasivos } from '@/domain/rules/habilidades'
import type { TemplateConfig } from '@/domain/rules/config'
import { calcularHoja, type EstadoPersonaje, type HojaCalculada } from '@/domain/rules/sheet'

export type DatosPersonaje = {
  pj: Personaje
  xp: number
  holdings: readonly Holding[]
  items: readonly Item[]
  secundarias: readonly Secundaria[]
  conjuntos?: readonly ConjuntoItems[]
  /** Para las pasivas: las habilidades del personaje y su glosario. */
  habilidades?: readonly HabilidadPj[]
  skills?: readonly Habilidad[]
}

/** Conjuntos que tienen todas sus piezas equipadas por este personaje. */
export function conjuntosCompletos(d: Pick<DatosPersonaje, 'holdings' | 'items' | 'conjuntos'>): ConjuntoItems[] {
  const equipados = new Set(d.holdings.filter((h) => h.location === 'equipado' && h.item_id).map((h) => h.item_id))
  return (d.conjuntos ?? []).filter((c) => c.piece_count > 0 && d.items.filter((i) => i.set_id === c.id && equipados.has(i.id)).length === c.piece_count)
}

/** Convierte las filas de la base en el estado que recibe el motor de reglas (spec §9). */
export function estadoDe(d: DatosPersonaje): EstadoPersonaje {
  const porId = new Map(d.items.map((i) => [i.id, i]))
  return {
    xp: d.xp,
    base: d.pj.base_stats,
    equipados: d.holdings
      .filter((h) => h.location === 'equipado' && h.item_id && h.slot)
      .map((h) => ({ slot: h.slot ?? '', modifiers: porId.get(h.item_id ?? '')?.modifiers ?? [] })),
    buffs: d.pj.buffs,
    acOverrides: d.pj.ac_overrides,
    conjuntos: conjuntosCompletos(d).map((c) => ({ nombre: c.name, bonus: c.bonus })),
    pasivas: bonosPasivos((d.habilidades ?? []).map((h) => d.skills?.find((s) => s.id === h.skill_id)).filter((s): s is Habilidad => Boolean(s))),
    gastos: d.pj.resource_spent,
    maximos: d.pj.resource_overrides,
    habilidadesSecundarias: d.secundarias.map((s) => ({ key: s.key, name: s.name, stat: s.stat_key, proficient: s.proficient, extraBonus: s.extra_bonus })),
  }
}

export const hojaDe = (config: TemplateConfig, d: DatosPersonaje): HojaCalculada => calcularHoja(config, estadoDe(d))
