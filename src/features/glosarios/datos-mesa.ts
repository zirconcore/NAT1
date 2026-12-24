import { useQuery } from '@tanstack/react-query'
import { useDb } from '@/app/backend-context'
import type { ConjuntoItems, Habilidad, HabilidadPj, Holding, Item, Personaje, Secundaria, XpEntrada } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import type { DatosPersonaje } from '@/features/personaje/estado'

/** Todo lo que el máster necesita para calcular las hojas del grupo (panel, entregar, aprobaciones). */
export function useGrupoCompleto() {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['grupo', mesa.id],
    meta: { tables: ['characters', 'xp_entries', 'holdings', 'items', 'secondary_skills', 'character_skills', 'item_sets', 'skills'] },
    queryFn: async () => {
      const eq = { mesa_id: mesa.id }
      const [pjs, xp, holdings, items, secundarias, habilidades, conjuntos, skills] = await Promise.all([
        db.select<Personaje>('characters', { eq: { ...eq, archived_at: null }, order: [['created_at', 'asc']] }),
        db.select<XpEntrada & { mesa_id: string }>('xp_entries', { eq }),
        db.select<Holding>('holdings', { eq }),
        db.select<Item>('items', { eq }),
        db.select<Secundaria & { mesa_id: string }>('secondary_skills', { eq }),
        db.select<HabilidadPj & { mesa_id: string }>('character_skills', { eq }),
        db.select<ConjuntoItems>('item_sets', { eq }),
        db.select<Habilidad>('skills', { eq }),
      ])
      const datos: (DatosPersonaje & { habilidades: HabilidadPj[] })[] = pjs.map((pj) => ({
        pj,
        xp: xp.filter((x) => x.character_id === pj.id).reduce((s, x) => s + x.amount, 0),
        holdings: holdings.filter((h) => h.character_id === pj.id),
        items,
        secundarias: secundarias.filter((s) => s.character_id === pj.id),
        habilidades: habilidades.filter((h) => h.character_id === pj.id),
        conjuntos,
        skills,
      }))
      return datos
    },
  })
}
