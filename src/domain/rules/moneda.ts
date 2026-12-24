import type { TemplateConfig } from './config'

type Moneda = TemplateConfig['currency'][number]
export type Parte = Moneda & { cantidad: number }

const ordenadas = (c: Pick<TemplateConfig, 'currency'>) => [...c.currency].sort((a, b) => b.value - a.value)

/**
 * Reparte un saldo (en la unidad mínima) entre las denominaciones, de la mayor a la menor:
 * 1234 cobre → 12 oro, 3 plata, 4 cobre. Así el cambio se da solo (decisión 8).
 */
export function desglose(config: Pick<TemplateConfig, 'currency'>, total: number): Parte[] {
  let resto = Math.abs(Math.trunc(total))
  return ordenadas(config).map((m) => {
    const cantidad = Math.floor(resto / m.value)
    resto -= cantidad * m.value
    return { ...m, cantidad }
  })
}

/** «12 oro · 3 plata · 4 cobre»; solo las denominaciones con algo, y «0 cobre» si no hay nada. */
export function formatoMoneda(config: Pick<TemplateConfig, 'currency'>, total: number, corto = false): string {
  const partes = desglose(config, total).filter((p) => p.cantidad > 0)
  const menor = ordenadas(config).at(-1)
  const nombre = (m: Moneda) => (corto ? m.abbr : m.name.toLowerCase())
  const sep = corto ? ' ' : ' · '
  const texto =
    partes.length === 0
      ? `0${corto ? '' : ' '}${menor ? nombre(menor) : ''}`
      : partes.map((p) => `${p.cantidad.toLocaleString('es-CO')}${corto ? '' : ' '}${nombre(p)}`).join(sep)
  return total < 0 ? `−${texto}` : texto
}

/** Convierte cantidades por denominación ({oro: 1, plata: 3}) a la unidad mínima. */
export function aUnidadMinima(config: Pick<TemplateConfig, 'currency'>, cantidades: Readonly<Record<string, number>>): number {
  return config.currency.reduce((t, m) => t + Math.trunc(cantidades[m.key] ?? 0) * m.value, 0)
}

/** Paga un monto: devuelve el saldo nuevo ya desglosado, o null si no alcanza. */
export function pagar(config: Pick<TemplateConfig, 'currency'>, saldo: number, monto: number): Parte[] | null {
  if (monto < 0 || saldo < monto) return null
  return desglose(config, saldo - monto)
}
