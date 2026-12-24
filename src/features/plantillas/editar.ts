import { abreviar, type TemplateConfig } from '@/domain/rules/config'
import type { EstadoPersonaje } from '@/domain/rules/sheet'

/** Clave estable a partir de un nombre: "Fuerza de voluntad" → "fuerza_de_voluntad". */
export function slug(nombre: string): string {
  const s = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return /^[a-z]/.test(s) ? s.slice(0, 40) : `k_${s}`.slice(0, 40)
}

/** Clave que no choca con las existentes (agrega _2, _3…). */
export function claveUnica(nombre: string, usadas: Iterable<string>): string {
  const set = new Set(usadas)
  const base = slug(nombre || 'nuevo')
  if (!set.has(base)) return base
  for (let i = 2; ; i++) if (!set.has(`${base}_${i}`)) return `${base}_${i}`
}

/** Todas las claves usadas por principales y secundarias (comparten espacio de nombres). */
export function clavesDeEstadisticas(c: TemplateConfig): string[] {
  const out = c.primaryStats.map((p) => p.key)
  if (c.secondaryStats.enabled) for (const par of Object.values(c.secondaryStats.map)) out.push(...par.map((s) => s.key))
  return out
}

type Sec = { key: string; name: string; abbr: string }
const parPorDefecto = (c: TemplateConfig, key: string, name: string): [Sec, Sec] => {
  const usadas = clavesDeEstadisticas(c)
  const a = claveUnica(`${key}_a`, usadas)
  const b = claveUnica(`${key}_b`, [...usadas, a])
  return [
    { key: a, name: `${name} A`, abbr: `${abreviar(name).slice(0, 2)}A` },
    { key: b, name: `${name} B`, abbr: `${abreviar(name).slice(0, 2)}B` },
  ]
}

export function agregarPrincipal(c: TemplateConfig, name: string): TemplateConfig {
  const key = claveUnica(name, clavesDeEstadisticas(c))
  const abbr = name.normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3).toUpperCase() || 'NEW'
  const sig: TemplateConfig = { ...c, primaryStats: [...c.primaryStats, { key, name, abbr }] }
  if (sig.secondaryStats.enabled) sig.secondaryStats = { enabled: true, map: { ...sig.secondaryStats.map, [key]: parPorDefecto(sig, key, name) } }
  return sig
}

/** Quita una principal y todo lo que la referencia (secundarias, armor class y habilidades predefinidas). */
export function quitarPrincipal(c: TemplateConfig, key: string): TemplateConfig {
  const sig: TemplateConfig = {
    ...c,
    primaryStats: c.primaryStats.filter((p) => p.key !== key),
    armorClass: c.armorClass.map((a) => ({ ...a, stats: a.stats.filter((s) => s !== key) })),
  }
  if (c.secondaryStats.enabled) {
    const map = { ...c.secondaryStats.map }
    delete map[key]
    sig.secondaryStats = { enabled: true, map }
  }
  if (c.secondarySkills.mode === 'predefined') {
    const list = c.secondarySkills.list.filter((h) => h.stat !== key)
    sig.secondarySkills = list.length > 0 ? { mode: 'predefined', list } : { mode: 'free' }
  }
  return sig
}

export function activarSecundarias(c: TemplateConfig, activar: boolean): TemplateConfig {
  if (!activar) return { ...c, secondaryStats: { enabled: false } }
  let sig: TemplateConfig = { ...c, secondaryStats: { enabled: true, map: {} } }
  for (const p of c.primaryStats) {
    sig = { ...sig, secondaryStats: { enabled: true, map: { ...(sig.secondaryStats.enabled ? sig.secondaryStats.map : {}), [p.key]: parPorDefecto(sig, p.key, p.name) } } }
  }
  return sig
}

/** Mueve un elemento de una lista una posición (para tiers y ranuras, accesible sin arrastrar). */
export function mover<T>(lista: readonly T[], i: number, delta: -1 | 1): T[] {
  const j = i + delta
  if (j < 0 || j >= lista.length) return [...lista]
  const out = [...lista]
  const a = out[i] as T
  out[i] = out[j] as T
  out[j] = a
  return out
}

/** Personaje de muestra para la hoja en vivo del resumen: puntos repartidos parejo. */
export function personajeDeEjemplo(c: TemplateConfig): EstadoPersonaje {
  const n = c.primaryStats.length
  const parejo = Math.floor(c.pointsTotal / Math.max(1, n))
  const valor = Math.min(c.creationRange.max, Math.max(c.creationRange.min, parejo))
  const base: Record<string, number> = {}
  for (const p of c.primaryStats) {
    base[p.key] = valor
    if (c.secondaryStats.enabled) for (const s of c.secondaryStats.map[p.key] ?? []) base[s.key] = valor
  }
  return {
    xp: 0,
    base,
    equipados: [],
    buffs: {},
    gastos: {},
    maximos: {},
    habilidadesSecundarias:
      c.secondarySkills.mode === 'predefined' ? c.secondarySkills.list.map((h) => ({ key: h.key, name: h.name, stat: h.stat, proficient: false, extraBonus: 0 })) : [],
  }
}

/** Umbrales de XP por defecto al pasar a modo incremental: crecen de a poco. */
export function umbralesIncrementales(c: TemplateConfig): Record<string, number> {
  const out: Record<string, number> = {}
  let total = 0
  for (let n = c.levels.min + 1; n <= c.levels.max; n++) {
    total += 1000 * (n - c.levels.min)
    out[String(n)] = total
  }
  return out
}
