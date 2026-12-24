import { useQuery } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { useDb, useSession } from '@/app/backend-context'
import type { Mesa, Miembro, Perfil, Personaje } from '@/data/api'
import type { TemplateConfig } from '@/domain/rules/config'

export type MiembroConPerfil = Miembro & { perfil: Perfil | null }
export type MesaCtx = {
  mesa: Mesa
  config: TemplateConfig | null
  rol: 'master' | 'player'
  /** Es el máster principal (el dueño de la mesa). */
  esDueno: boolean
  /** La mesa está cerrada entre sesiones: solo se puede mirar (los másteres preparan contenido). */
  cerrada: boolean
  userId: string
  miembros: MiembroConPerfil[]
  /** Personaje activo del usuario (jugador) en esta mesa. */
  miPersonaje: Personaje | null
}

export const MesaContext = createContext<MesaCtx | null>(null)

export function useMesa(): MesaCtx {
  const c = useContext(MesaContext)
  if (!c) throw new Error('Falta MesaContext')
  return c
}

/** Carga la mesa, los miembros con su perfil y el personaje propio. */
export function useCargarMesa(mesaId: string) {
  const db = useDb()
  const userId = useSession()?.user.id ?? ''
  const mesa = useQuery({
    queryKey: ['mesas', mesaId],
    queryFn: async () => (await db.select<Mesa>('mesas', { eq: { id: mesaId } }))[0] ?? null,
  })
  const miembros = useQuery({
    queryKey: ['mesa_members', mesaId],
    meta: { tables: ['mesa_members', 'profiles'] },
    queryFn: async () => {
      const lista = await db.select<Miembro>('mesa_members', { eq: { mesa_id: mesaId }, order: [['joined_at', 'asc']] })
      const perfiles = await db.select<Perfil>('profiles', { in: { id: lista.map((m) => m.user_id) } })
      const porId = new Map(perfiles.map((p) => [p.id, p]))
      return lista.map((m) => ({ ...m, perfil: porId.get(m.user_id) ?? null }))
    },
  })
  const personaje = useQuery({
    queryKey: ['characters', mesaId, 'mio'],
    queryFn: async () =>
      (await db.select<Personaje>('characters', { eq: { mesa_id: mesaId, user_id: userId, archived_at: null } }))[0] ?? null,
  })
  const ctx: MesaCtx | null =
    mesa.data && miembros.data
      ? {
          mesa: mesa.data,
          config: mesa.data.config,
          rol: miembros.data.find((m) => m.user_id === userId)?.role ?? 'player',
          esDueno: mesa.data.master_id === userId,
          cerrada: Boolean(mesa.data.closed_at),
          userId,
          miembros: miembros.data,
          miPersonaje: personaje.data ?? null,
        }
      : null
  return { ctx, cargando: mesa.isPending || miembros.isPending || personaje.isPending, noExiste: mesa.data === null, error: mesa.error ?? miembros.error }
}

/** Nick visible de un usuario de la mesa. */
export function nickDe(ctx: MesaCtx, userId: string | null | undefined): string {
  return ctx.miembros.find((m) => m.user_id === userId)?.perfil?.nickname ?? 'Alguien'
}
