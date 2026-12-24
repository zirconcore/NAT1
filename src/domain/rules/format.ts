const MENOS = '−'

export function formatoBono(n: number): string {
  return n >= 0 ? `+${n}` : `${MENOS}${Math.abs(n)}`
}

export function formatoAC(v: { esTirada: boolean; total: number }): string {
  if (!v.esTirada) return String(v.total)
  return `d20 ${v.total >= 0 ? '+' : MENOS} ${Math.abs(v.total)}`
}

const miles = new Intl.NumberFormat('es-CO', { useGrouping: 'always', maximumFractionDigits: 2 })

export function formatoNumero(n: number): string {
  return miles.format(n)
}
