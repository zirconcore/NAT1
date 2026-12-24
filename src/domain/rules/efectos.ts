import type { TemplateConfig } from './config'

/** Cantidad fija o una tirada como «2d4+2» (la persona escribe lo que sacó o usa el dado virtual). */
export type Cantidad = { fixed: number } | { dice: string; plus?: number }
export type EfectoSpec =
  | { type: 'recover' | 'damage'; resource: string; amount: Cantidad }
  | { type: 'buff'; target: string; amount: Cantidad; turns: Cantidad | null; untilCombatEnd?: boolean }
  | { type: 'add_condition'; condition: string; turns: Cantidad | null; untilCombatEnd?: boolean }
  | { type: 'remove_condition'; conditions: string[] }

/** El mismo efecto con las tiradas ya hechas: es lo que reciben las RPC. */
export type EfectoResuelto =
  | { type: 'recover' | 'damage'; resource: string; amount: number }
  | { type: 'buff'; target: string; amount: number; turns: number | null; untilCombatEnd?: boolean }
  | { type: 'add_condition'; condition: string; turns: number | null; untilCombatEnd?: boolean }
  | { type: 'remove_condition'; conditions: string[] }

export type Dados = { n: number; caras: number; mas: number }

/** «2d4+2» → {n: 2, caras: 4, mas: 2}; «d20» → 1d20. null si no es una tirada válida. */
export function parseDados(texto: string): Dados | null {
  const m = /^(\d{1,2})?d(\d{1,4})([+-]\d{1,4})?$/.exec(texto.toLowerCase().replace(/\s+/g, ''))
  if (!m) return null
  const n = Number(m[1] ?? '1')
  const caras = Number(m[2])
  if (n < 1 || n > 20 || caras < 2 || caras > 1000) return null
  return { n, caras, mas: Number(m[3] ?? '0') }
}

export const rangoDados = (d: Dados) => ({ min: d.n + d.mas, max: d.n * d.caras + d.mas })
export const textoCantidad = (c: Cantidad) => ('fixed' in c ? String(c.fixed) : c.dice)

/** Cantidades que piden una tirada, para preguntarlas antes de aplicar el efecto. */
export function tiradasNecesarias(spec: EfectoSpec): { campo: 'amount' | 'turns'; dice: string }[] {
  const out: { campo: 'amount' | 'turns'; dice: string }[] = []
  if ('amount' in spec && 'dice' in spec.amount) out.push({ campo: 'amount', dice: spec.amount.dice })
  if ('turns' in spec && spec.turns && 'dice' in spec.turns) out.push({ campo: 'turns', dice: spec.turns.dice })
  return out
}

const valor = (c: Cantidad, tirada: number | undefined) => ('fixed' in c ? c.fixed : (tirada ?? 0))

/** Reemplaza cada tirada por lo que salió. */
export function resolverEfecto(spec: EfectoSpec, tiradas: Partial<Record<'amount' | 'turns', number>> = {}): EfectoResuelto {
  switch (spec.type) {
    case 'recover':
    case 'damage':
      return { type: spec.type, resource: spec.resource, amount: Math.abs(valor(spec.amount, tiradas.amount)) }
    case 'buff':
      return { type: 'buff', target: spec.target, amount: valor(spec.amount, tiradas.amount), turns: spec.turns ? Math.max(1, valor(spec.turns, tiradas.turns)) : null, untilCombatEnd: spec.untilCombatEnd }
    case 'add_condition':
      return { type: 'add_condition', condition: spec.condition, turns: spec.turns ? Math.max(1, valor(spec.turns, tiradas.turns)) : null, untilCombatEnd: spec.untilCombatEnd }
    case 'remove_condition':
      return spec
  }
}

/** Nombre corto de un destino de buffo: «FUE», «Bloqueo», «Vida máx.», o el nombre del estado. */
export function nombreObjetivo(config: TemplateConfig, target: string, corto = true): string {
  const [tipo, key = ''] = target.split(':')
  if (tipo === 'stat') {
    const p = config.primaryStats.find((x) => x.key === key)
    if (p) return corto ? p.abbr : p.name
    if (config.secondaryStats.enabled)
      for (const par of Object.values(config.secondaryStats.map)) for (const s of par) if (s.key === key) return corto ? s.abbr : s.name
  }
  if (tipo === 'ac') return config.armorClass.find((a) => a.key === key)?.name ?? key
  if (tipo === 'resource') return `${config.resources.find((r) => r.key === key)?.name ?? key} máx.`
  if (tipo === 'condition') return config.conditions.find((c) => c.key === key)?.name ?? key
  if (tipo === 'skill2') return config.secondarySkills.mode === 'predefined' ? (config.secondarySkills.list.find((h) => h.key === key)?.name ?? key) : key
  return key
}

/** Descripción de un efecto, como «FUE +2 · 2 turnos» o «Recupera 2d4+2 de Vida». */
export function describirEfecto(config: TemplateConfig, e: EfectoSpec | EfectoResuelto): string {
  const cant = (c: Cantidad | number) => (typeof c === 'number' ? String(c) : textoCantidad(c))
  const duracion = (t: Cantidad | number | null, fin?: boolean) =>
    fin ? ' · hasta el fin del combate' : t === null ? '' : ` · ${cant(t)} turno${cant(t) === '1' ? '' : 's'}`
  const recurso = (k: string) => config.resources.find((r) => r.key === k)?.name ?? k
  switch (e.type) {
    case 'recover':
      return `Recupera ${cant(e.amount)} de ${recurso(e.resource)}`
    case 'damage':
      return `Resta ${cant(e.amount)} de ${recurso(e.resource)}`
    case 'buff': {
      const t = cant(e.amount)
      return `${nombreObjetivo(config, e.target)} ${t.startsWith('-') || t.startsWith('d') || /^\d+d/.test(t) ? t : `+${t}`}${duracion(e.turns, e.untilCombatEnd)}`
    }
    case 'add_condition':
      return `Aplica ${nombreObjetivo(config, `condition:${e.condition}`)}${duracion(e.turns, e.untilCombatEnd)}`
    case 'remove_condition':
      return `Quita ${e.conditions.map((k) => nombreObjetivo(config, `condition:${k}`)).join(', ')}`
  }
}

/** Fila de la tabla effects. */
export type EfectoActivo = {
  id: string
  character_id: string | null
  npc_id: string | null
  target: string
  amount: number
  turns_left: number | null
  until_combat_end: boolean
  source_kind: 'master' | 'skill' | 'item'
  source_label: string
}

/** Etiqueta de un efecto activo: «FUE +2 · 2 turnos · por Furia». */
export function etiquetaEfecto(config: TemplateConfig, e: EfectoActivo): string {
  const nombre = nombreObjetivo(config, e.target)
  const valor = e.target.startsWith('condition:') ? '' : ` ${e.amount > 0 ? '+' : ''}${e.amount}`
  const dura = e.until_combat_end ? ' · hasta el fin del combate' : e.turns_left !== null ? ` · ${e.turns_left} turno${e.turns_left === 1 ? '' : 's'}` : ''
  const por = e.source_label ? ` · por ${e.source_label}` : ''
  return `${nombre}${valor}${dura}${por}`
}
