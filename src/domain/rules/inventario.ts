import type { TemplateConfig } from './config'

export type Ubicacion = 'inventario' | 'baul' | 'equipado'
export type ObjetoConPeso = { ubicacion: Ubicacion; cantidad: number; peso: number }

export function pesoTotal(objetos: readonly ObjetoConPeso[], ubicacion: Ubicacion): number {
  const total = objetos.filter((o) => o.ubicacion === ubicacion).reduce((t, o) => t + o.cantidad * o.peso, 0)
  return Math.round(total * 100) / 100
}

export function calcularNegocio(
  config: TemplateConfig,
  monto: number,
): { comision: number; ganancia: number; nombre: string } | null {
  const negocio = config.modules.business
  if (!negocio?.enabled) return null
  const comision = Math.floor((monto * negocio.feePercent) / 100)
  return { comision, ganancia: monto - comision, nombre: negocio.feeName }
}
