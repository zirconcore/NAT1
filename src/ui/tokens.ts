/** Tema Forja (spec §11.1). Mantener en sincronía con src/index.css: lo verifica tokens.test.ts. */
export const base = {
  bg: '#151315',
  surfaceSidebar: '#121012',
  surface1: '#1d1a1d',
  surface2: '#241f24',
  border: '#2f2a2f',
  track: '#2a252a',
  text: '#f0ebe6',
  textSoft: '#c4bcb5',
  textMuted: '#b3aaa3',
  brand: '#f08a5d',
} as const

export const statPalette = [
  { nombre: 'brasa', tone: '#f08a5d', ink: '#f6a983' },
  { nombre: 'jade', tone: '#5cc9a7', ink: '#86dcc0' },
  { nombre: 'ambar', tone: '#e6b450', ink: '#f0cb7e' },
  { nombre: 'cielo', tone: '#6fb3f2', ink: '#98c9f6' },
  { nombre: 'violeta', tone: '#b394f0', ink: '#c9b2f5' },
  { nombre: 'rosa', tone: '#f07fa8', ink: '#f5a3c1' },
  { nombre: 'lima', tone: '#a8cf5a', ink: '#c3e08a' },
  { nombre: 'cian', tone: '#62c6dc', ink: '#86d6e4' },
] as const

export const resourceColors = {
  vida: { fill: '#ef6f6a', ink: '#f49a96' },
  mana: { fill: '#5fa8f0', ink: '#92c3f5' },
  cordura: { fill: '#c08cf0', ink: '#d3b3f5' },
} as const

export const sectionColors = {
  hoja: '#f6a983',
  habilidades: '#86d6e4',
  equipo: '#e2b98c',
  inventario: '#f0cb7e',
  misiones: '#98c9f6',
  informacion: '#86dcc0',
  conocidos: '#c9b2f5',
  debilidades: '#f5a3c1',
  armorClass: '#b6c8da',
} as const

export const statusColors = { success: '#86dcc0', warning: '#f0cb7e', danger: '#f49a96' } as const

export function colorEstadistica(indice: number): { nombre: string; tone: string; ink: string } {
  return statPalette[((indice % statPalette.length) + statPalette.length) % statPalette.length] ?? statPalette[0]
}

export function tinte(hex: string, alfa: number): string {
  const h = hex.replace('#', '')
  const c = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return `rgba(${c(0)}, ${c(2)}, ${c(4)}, ${alfa})`
}
