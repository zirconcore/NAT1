import type { TemplateConfig } from './config'

export type ErrorPuntos = { campo: string; mensaje: string }

const enteroValido = (v: number | undefined): v is number => v !== undefined && Number.isInteger(v)

/** Reglas de reparto de puntos (spec §9.3). Mensajes listos para mostrar. */
export function validarPuntos(config: TemplateConfig, base: Readonly<Record<string, number>>): ErrorPuntos[] {
  const errores: ErrorPuntos[] = []
  const { min, max } = config.creationRange
  let suma = 0

  for (const p of config.primaryStats) {
    const v = base[p.key]
    if (!enteroValido(v)) {
      errores.push({ campo: `stat:${p.key}`, mensaje: `Asigna un número entero a ${p.name}` })
      continue
    }
    suma += v
    if (v < min || v > max) errores.push({ campo: `stat:${p.key}`, mensaje: `${p.name} debe estar entre ${min} y ${max}` })
  }

  const diferencia = config.pointsTotal - suma
  if (diferencia > 0) {
    errores.push({ campo: 'principales', mensaje: diferencia === 1 ? 'Te falta 1 punto' : `Te faltan ${diferencia} puntos` })
  }
  if (diferencia < 0) {
    const exceso = -diferencia
    errores.push({ campo: 'principales', mensaje: exceso === 1 ? 'Te pasaste por 1 punto' : `Te pasaste por ${exceso} puntos` })
  }

  if (config.secondaryStats.enabled) {
    for (const p of config.primaryStats) {
      const par = config.secondaryStats.map[p.key]
      if (!par) continue
      const [a, b] = par
      const va = base[a.key] ?? 0
      const vb = base[b.key] ?? 0
      for (const [s, v] of [[a, va], [b, vb]] as const) {
        if (!Number.isInteger(v) || v < 1) errores.push({ campo: `stat:${s.key}`, mensaje: `${s.name} debe ser al menos 1` })
      }
      const objetivo = 2 * (base[p.key] ?? 0)
      if (va + vb !== objetivo) {
        errores.push({ campo: `pareja:${p.key}`, mensaje: `${a.name} y ${b.name} deben sumar ${objetivo} (llevan ${va + vb})` })
      }
    }
  }

  return errores
}
