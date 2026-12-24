import { desdeV1, type TemplateConfig } from '../config'

/** Plantilla pequeña y válida (niveles 1–3, 2 principales) para pruebas unitarias. */
export function configMinima(): TemplateConfig {
  return desdeV1({
    version: 1,
    levels: { min: 1, max: 3 },
    xp: { mode: 'incremental', thresholds: { '2': 100, '3': 300 } },
    primaryStats: [
      { key: 'fuerza', name: 'Fuerza', abbr: 'FUE' },
      { key: 'mente', name: 'Mente', abbr: 'MEN' },
    ],
    pointsTotal: 20,
    creationRange: { min: 1, max: 20 },
    modifier: { preset: 'dnd' },
    proficiency: { mode: 'auto_threshold', threshold: 14, byLevel: [{ from: 1, to: 3, bonus: 2 }] },
    secondaryStats: {
      enabled: true,
      map: {
        fuerza: [{ key: 'aguante', name: 'Aguante' }, { key: 'potencia', name: 'Potencia' }],
        mente: [{ key: 'memoria', name: 'Memoria' }, { key: 'astucia', name: 'Astucia' }],
      },
    },
    armorClass: [{ key: 'bloqueo', name: 'Bloqueo', base: 10, stats: ['fuerza'], addProficiency: false }],
    resources: [{ key: 'vida', name: 'Vida', base: 20, spentLabel: 'Daño sufrido', color: 'vida' }],
    tiers: [{ key: 'a', name: 'A', color: '#c9b2f5' }],
    equipmentSlots: [{ key: 'arma', name: 'Arma', icon: 'arma', allowsModifiers: true }],
    secondarySkills: { mode: 'free' },
    modules: {
      chest: true,
      missions: true,
      weaknesses: true,
      business: { enabled: false },
      skillImprovement: { enabled: false },
    },
    weightUnit: 'kg',
  })
}
