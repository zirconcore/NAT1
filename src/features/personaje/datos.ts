import { useQuery } from '@tanstack/react-query'
import { useDb } from '@/app/backend-context'
import type {
  Asignacion, ConjuntoItems, Debilidad, Habilidad, HabilidadPj, Holding, Item, ItemSkill, Mision, Personaje, Raza, Secundaria, XpEntrada,
} from '@/data/api'

export type FichaCompleta = {
  pj: Personaje
  raza: Raza | null
  xp: XpEntrada[]
  xpTotal: number
  holdings: Holding[]
  items: Item[]
  conjuntos: ConjuntoItems[]
  habilidades: HabilidadPj[]
  skills: Habilidad[]
  itemSkills: ItemSkill[]
  secundarias: Secundaria[]
  debilidades: Debilidad[]
  misiones: (Asignacion & { mision: Mision | null })[]
}

/** Todo lo de un personaje, leído con los permisos de quien mira (dueño o máster). */
export function useFicha(characterId: string | undefined) {
  const db = useDb()
  return useQuery({
    queryKey: ['ficha', characterId],
    enabled: Boolean(characterId),
    meta: {
      tables: ['characters', 'xp_entries', 'holdings', 'items', 'character_skills', 'skills', 'item_skills', 'secondary_skills', 'weaknesses', 'missions', 'mission_assignments', 'races', 'item_sets', 'effects'],
    },
    queryFn: async (): Promise<FichaCompleta | null> => {
      const id = characterId ?? ''
      const [pj] = await db.select<Personaje>('characters', { eq: { id } })
      if (!pj) return null
      const deEste = { eq: { character_id: id } }
      const [xp, holdings, habilidades, secundarias, debilidades, asignaciones] = await Promise.all([
        db.select<XpEntrada>('xp_entries', { ...deEste, order: [['created_at', 'desc']] }),
        db.select<Holding>('holdings', { ...deEste, order: [['created_at', 'asc']] }),
        db.select<HabilidadPj>('character_skills', { ...deEste, order: [['created_at', 'asc']] }),
        db.select<Secundaria>('secondary_skills', { ...deEste, order: [['created_at', 'asc']] }),
        db.select<Debilidad>('weaknesses', { ...deEste, order: [['created_at', 'asc']] }),
        db.select<Asignacion>('mission_assignments', deEste),
      ])
      const itemIds = [...new Set(holdings.map((h) => h.item_id).filter((x): x is string => Boolean(x)))]
      const [items, itemSkills, misiones, razas, conjuntos] = await Promise.all([
        db.select<Item>('items', { in: { id: itemIds } }),
        db.select<ItemSkill>('item_skills', { in: { item_id: itemIds } }),
        db.select<Mision>('missions', { in: { id: asignaciones.map((a) => a.mission_id) } }),
        pj.race_id ? db.select<Raza>('races', { eq: { id: pj.race_id } }) : Promise.resolve([]),
        db.select<ConjuntoItems>('item_sets', { eq: { mesa_id: pj.mesa_id } }),
      ])
      const skillIds = [...new Set([...habilidades.map((h) => h.skill_id), ...itemSkills.map((x) => x.skill_id)])]
      const skills = await db.select<Habilidad>('skills', { in: { id: skillIds } })
      return {
        pj,
        raza: razas[0] ?? null,
        xp,
        xpTotal: xp.reduce((s, x) => s + x.amount, 0),
        holdings,
        items,
        conjuntos,
        habilidades,
        skills,
        itemSkills,
        secundarias,
        debilidades,
        misiones: asignaciones.map((a) => ({ ...a, mision: misiones.find((m) => m.id === a.mission_id) ?? null })),
      }
    },
  })
}
