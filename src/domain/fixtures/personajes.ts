import type { EstadoPersonaje } from '../rules/sheet'

const claves = [
  'fuerza', 'destreza', 'constitucion', 'inteligencia', 'sabiduria', 'apariencia',
  'estamina', 'musculatura', 'balance', 'punteria', 'resistencia', 'salud',
  'conocimiento', 'logica', 'voluntad', 'intuicion', 'carisma', 'verborrea',
] as const

/** El personaje de ejemplo del Excel: todo en 12, 17.750 de XP, nada equipado (spec §9.2). */
export const sebastianExcel: EstadoPersonaje = {
  xp: 17750,
  base: Object.fromEntries(claves.map((k) => [k, 12])),
  equipados: [],
  buffs: {},
  gastos: {},
  maximos: {},
  habilidadesSecundarias: [],
}

/** El Sebastián de los mockups: 72 / 144 válidos, espada (+2 FUE) y pechera (+1 Bloqueo). */
export const sebastianDemo: EstadoPersonaje = {
  xp: 17750,
  base: {
    fuerza: 12, destreza: 14, constitucion: 12, inteligencia: 10, sabiduria: 12, apariencia: 12,
    estamina: 12, musculatura: 12, balance: 14, punteria: 14, resistencia: 10, salud: 14,
    conocimiento: 12, logica: 8, voluntad: 13, intuicion: 11, carisma: 14, verborrea: 10,
  },
  equipados: [
    { slot: 'arma_principal', modifiers: [{ target: 'stat:fuerza', value: 2 }] },
    { slot: 'pechera', modifiers: [{ target: 'ac:bloqueo', value: 1 }] },
  ],
  buffs: {},
  gastos: { vida: 6, mana: 8, cordura: 2 },
  maximos: {},
  habilidadesSecundarias: [],
}

export const equipoDemo = [
  { nombre: 'Espada de hueso', tier: 'b', ranura: 'Arma principal', efecto: '+2 FUE' },
  { nombre: 'Pechera de cuero', tier: 'c', ranura: 'Pechera', efecto: '+1 Bloqueo' },
]
