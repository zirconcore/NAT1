import type { TemplateConfig } from './config'

/** XP total acumulada para alcanzar `nivel` (spec §9.1). */
export function xpParaNivel(config: TemplateConfig, nivel: number): number {
  const { min, max } = config.levels
  const n = Math.min(Math.max(nivel, min), max)
  if (n === min) return 0
  if (config.xp.mode === 'linear') return (n - min) * config.xp.perLevel
  const v = config.xp.thresholds[String(n)]
  if (v === undefined) throw new Error(`La plantilla no define la XP del nivel ${n}`)
  return v
}

export function nivelPorXp(config: TemplateConfig, xp: number): number {
  for (let n = config.levels.max; n > config.levels.min; n--) {
    if (xp >= xpParaNivel(config, n)) return n
  }
  return config.levels.min
}

export type ProgresoNivel = {
  nivel: number
  xp: number
  desde: number
  hasta: number | null
  faltan: number | null
  fraccion: number
}

export function progresoNivel(config: TemplateConfig, xp: number): ProgresoNivel {
  const nivel = nivelPorXp(config, xp)
  const desde = xpParaNivel(config, nivel)
  if (nivel >= config.levels.max) return { nivel, xp, desde, hasta: null, faltan: null, fraccion: 1 }
  const hasta = xpParaNivel(config, nivel + 1)
  return { nivel, xp, desde, hasta, faltan: hasta - xp, fraccion: (xp - desde) / (hasta - desde) }
}
