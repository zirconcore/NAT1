import { hexDe, type TemplateConfig } from './config'
import { progresoNivel, type ProgresoNivel } from './levels'
import { aplicaCompetencia, bonificador, competencia } from './modifiers'

export type Modificador = { target: string; value: number }
export type ItemEquipado = { slot: string; modifiers: readonly Modificador[] }
export type HabilidadSecundariaEstado = {
  key: string | null
  name: string
  stat: string | null
  proficient: boolean
  extraBonus: number
}
export type EstadoPersonaje = {
  xp: number
  base: Readonly<Record<string, number>>
  equipados: readonly ItemEquipado[]
  buffs: Readonly<Record<string, number>>
  gastos: Readonly<Record<string, number>>
  maximos: Readonly<Record<string, number>>
  habilidadesSecundarias: readonly HabilidadSecundariaEstado[]
  acOverrides?: Readonly<Record<string, AjusteAC>>
  /** Conjuntos con todas sus piezas equipadas: su bono cuenta como equipo (decisión 10). */
  conjuntos?: readonly { nombre: string; bonus: readonly Modificador[] }[]
  /** Bonos de las habilidades pasivas (objetivo 24). */
  pasivas?: Readonly<Record<string, number>>
}

export type LineaEstadistica = {
  key: string
  name: string
  base: number
  bonificador: number
  competencia: number
  equipo: number
  buff: number
  sumaAlDado: number
}
export type LineaPrincipal = LineaEstadistica & { abbr: string; indice: number; secundarias: LineaEstadistica[] }
/** Armor class con su desglose (objetivo 20): el máster puede cambiar la base y sumar un ajuste. */
export type ValorAC = {
  key: string
  name: string
  esTirada: boolean
  base: number
  estadistica: number
  competencia: number
  items: number
  buff: number
  /** Bono de habilidades pasivas. */
  habilidad: number
  ajuste: number
  motivo: string | null
  /** La base viene del máster y no de las reglas. */
  baseCambiada: boolean
  total: number
}
export type AjusteAC = { base?: number; ajuste?: number; motivo?: string }
export type RecursoCalculado = {
  key: string
  name: string
  /** Hex del color de la paleta. */
  color: string
  spentLabel: string
  max: number
  gastado: number
  actual: number
}
export type HabilidadSecundariaCalculada = {
  key: string | null
  name: string
  stat: string | null
  proficient: boolean
  total: number
}
export type HojaCalculada = {
  progreso: ProgresoNivel
  competencia: number
  principales: LineaPrincipal[]
  ac: ValorAC[]
  recursos: RecursoCalculado[]
  habilidadesSecundarias: HabilidadSecundariaCalculada[]
}

/** Calcula la hoja a partir de los datos de entrada (spec §9.1). Pura y determinista. */
export function calcularHoja(config: TemplateConfig, pj: EstadoPersonaje): HojaCalculada {
  const progreso = progresoNivel(config, pj.xp)
  const prof = competencia(config, progreso.nivel)
  const ranurasConBono = new Set(config.equipmentSlots.filter((s) => s.allowsModifiers).map((s) => s.key))
  const modificadores = [...pj.equipados.filter((i) => ranurasConBono.has(i.slot)).flatMap((i) => i.modifiers), ...(pj.conjuntos ?? []).flatMap((c) => c.bonus)]
  const equipo = (target: string) => modificadores.filter((m) => m.target === target).reduce((t, m) => t + m.value, 0)
  const pasiva = (target: string) => pj.pasivas?.[target] ?? 0
  // En las estadísticas, la columna de buffo suma también las pasivas; en el AC van aparte.
  const buff = (target: string) => (pj.buffs[target] ?? 0) + (target.startsWith('ac:') ? 0 : pasiva(target))

  const linea = (key: string, name: string): LineaEstadistica => {
    const base = pj.base[key] ?? 0
    const b = bonificador(config, base)
    const c = aplicaCompetencia(config, base) ? prof : 0
    const e = equipo(`stat:${key}`)
    const f = buff(`stat:${key}`)
    return { key, name, base, bonificador: b, competencia: c, equipo: e, buff: f, sumaAlDado: b + c + e + f }
  }

  const principales: LineaPrincipal[] = config.primaryStats.map((p, indice) => ({
    ...linea(p.key, p.name),
    abbr: p.abbr,
    indice,
    secundarias: config.secondaryStats.enabled
      ? (config.secondaryStats.map[p.key] ?? []).map((s) => linea(s.key, s.name))
      : [],
  }))

  const dado = new Map<string, number>()
  for (const p of principales) {
    dado.set(p.key, p.sumaAlDado)
    for (const s of p.secundarias) dado.set(s.key, s.sumaAlDado)
  }

  const ac: ValorAC[] = config.armorClass.map((a) => {
    const o = pj.acOverrides?.[a.key] ?? {}
    const esTirada = a.base === 'd20'
    const base = esTirada ? 0 : (o.base ?? (a.base as number))
    const estadistica = a.stats.reduce((t, s) => t + (dado.get(s) ?? 0), 0)
    const competenciaAC = a.addProficiency ? prof : 0
    const items = equipo(`ac:${a.key}`)
    const b = buff(`ac:${a.key}`)
    const ajuste = o.ajuste ?? 0
    const hab = pasiva(`ac:${a.key}`)
    return {
      key: a.key,
      name: a.name,
      esTirada,
      base,
      estadistica,
      competencia: competenciaAC,
      items,
      buff: b,
      habilidad: hab,
      ajuste,
      motivo: o.motivo ?? null,
      baseCambiada: !esTirada && o.base !== undefined,
      total: base + estadistica + competenciaAC + items + b + hab + ajuste,
    }
  })

  const recursos: RecursoCalculado[] = config.resources.map((r) => {
    const max = (pj.maximos[r.key] ?? r.base) + equipo(`resource:${r.key}`)
    const gastado = pj.gastos[r.key] ?? 0
    return { key: r.key, name: r.name, color: hexDe(config, r.color), spentLabel: r.spentLabel, max, gastado, actual: max - gastado }
  })

  const habilidadesSecundarias: HabilidadSecundariaCalculada[] = pj.habilidadesSecundarias.map((h) => ({
    key: h.key,
    name: h.name,
    stat: h.stat,
    proficient: h.proficient,
    total:
      (h.stat ? (dado.get(h.stat) ?? 0) : 0) +
      (h.proficient ? prof : 0) +
      h.extraBonus +
      (h.key ? equipo(`skill2:${h.key}`) + buff(`skill2:${h.key}`) : 0),
  }))

  return { progreso, competencia: prof, principales, ac, recursos, habilidadesSecundarias }
}
