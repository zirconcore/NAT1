import type { TemplateConfig } from './config'

/** Bonificador según los puntos base. Preset D&D = clamp(floor((p − 10) / 2), −5, +10), igual que el Excel. */
export function bonificador(config: TemplateConfig, puntos: number): number {
  if (config.modifier.preset === 'dnd') return Math.min(10, Math.max(-5, Math.floor((puntos - 10) / 2)))
  const rangos = [...config.modifier.ranges].sort((a, b) => a.from - b.from)
  const exacto = rangos.find((r) => r.from <= puntos && puntos <= r.to)
  if (exacto) return exacto.mod
  const primero = rangos[0]
  const ultimo = rangos[rangos.length - 1]
  if (!primero || !ultimo) return 0
  if (puntos < primero.from) return primero.mod
  if (puntos > ultimo.to) return ultimo.mod
  const debajo = [...rangos].reverse().find((r) => r.to < puntos)
  return debajo ? debajo.mod : primero.mod
}

export function competencia(config: TemplateConfig, nivel: number): number {
  return config.proficiency.byLevel.find((t) => t.from <= nivel && nivel <= t.to)?.bonus ?? 0
}

export function aplicaCompetencia(config: TemplateConfig, base: number): boolean {
  return config.proficiency.mode === 'auto_threshold' && base >= config.proficiency.threshold
}

/**
 * Tabla completa de bonificadores (objetivo 12). Con rangos personalizados, los valores que
 * ningún rango cubre vienen con mod null para marcarlos.
 */
export function tablaModificadores(config: TemplateConfig, desde = 1, hasta = 30): { puntos: number; mod: number | null }[] {
  const out: { puntos: number; mod: number | null }[] = []
  for (let p = desde; p <= hasta; p++) {
    if (config.modifier.preset === 'dnd') out.push({ puntos: p, mod: bonificador(config, p) })
    else out.push({ puntos: p, mod: config.modifier.ranges.find((r) => r.from <= p && p <= r.to)?.mod ?? null })
  }
  return out
}
