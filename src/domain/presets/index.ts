import type { TemplateConfig } from '../rules/config'
import { dnd5e } from './dnd5e'
import { personalizada } from './personalizada'
import { reminiscencia } from './reminiscencia'

export type PresetId = 'reminiscencia' | 'dnd5e' | 'personalizada'

export const PRESETS: Record<PresetId, { nombre: string; descripcion: string; config: TemplateConfig }> = {
  reminiscencia: {
    nombre: 'Reminiscencia',
    descripcion: 'La plantilla de tu Excel: 6 principales, 12 secundarias, cordura y negocio.',
    config: reminiscencia,
  },
  dnd5e: {
    nombre: 'DnD clásico',
    descripcion: 'Fiel a la 5.ª edición (SRD 5.1): 6 características, competencias y la tabla de XP oficial.',
    config: dnd5e,
  },
  personalizada: {
    nombre: 'Personalizada',
    descripcion: 'Una base sencilla (6 características, vida y 8 ranuras) para armar tus propias reglas.',
    config: personalizada,
  },
}

export { dnd5e, personalizada, reminiscencia }
