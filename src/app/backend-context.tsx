import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Backend, Session } from '@/data/backend'
import { AuthError, DbError, type Db } from '@/data/db'
import { mensajeDeError } from '@/lib/errors'

const BackendCtx = createContext<Backend | null>(null)

export function crearQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (n, e) => n < 1 && !(e instanceof DbError) && !(e instanceof AuthError),
      },
    },
  })
}

/** Tablas que escucha el puente de Realtime; al cambiar una, se refrescan sus consultas. */
const TABLAS_VIVAS = [
  'profiles', 'mesas', 'mesa_members', 'invitations', 'events', 'templates', 'skills', 'races', 'items', 'item_skills',
  'npcs', 'relationships', 'notes', 'characters', 'xp_entries', 'holdings', 'character_skills', 'secondary_skills',
  'weaknesses', 'missions', 'mission_assignments', 'historial', 'effects', 'combats', 'combat_participants', 'item_sets', 'trades',
  'skill_evolutions', 'groups', 'group_members', 'businesses', 'business_members', 'business_charges', 'business_periods', 'business_ledger',
] as const

function RealtimeBridge({ backend }: { backend: Backend }) {
  const qc = useQueryClient()
  const sesion = useSyncExternalStore(backend.auth.onChange, backend.auth.getSession)
  const activo = Boolean(sesion && !sesion.mfaPending && !sesion.recovery)
  useEffect(() => {
    if (!activo) return
    const quitar = TABLAS_VIVAS.map((t) =>
      backend.db.subscribe({ table: t }, (c) => {
        // '*': se cortó la conexión y pudo perderse algún aviso; se refresca todo.
        if (c.table === '*') return void qc.invalidateQueries()
        void qc.invalidateQueries({
          predicate: (q) => {
            const tablas = (q.meta?.tables as string[] | undefined) ?? [String(q.queryKey[0])]
            return tablas.includes(t)
          },
        })
      }),
    )
    return () => quitar.forEach((f) => f())
  }, [backend, qc, activo])
  return null
}

/** Al cambiar de usuario (o de nivel de sesión) se descarta la caché: nunca se muestran datos de otra cuenta. */
function ReiniciarCacheConLaSesion({ backend }: { backend: Backend }) {
  const qc = useQueryClient()
  useEffect(() => {
    const clave = (s: Session | null) => (s ? `${s.user.id}:${s.mfaPending}:${s.recovery}` : 'anon')
    let actual = clave(backend.auth.getSession())
    return backend.auth.onChange((s) => {
      const nueva = clave(s)
      if (nueva === actual) return
      actual = nueva
      void qc.resetQueries()
    })
  }, [backend, qc])
  return null
}

export function BackendProvider({ backend, client, children }: { backend: Backend; client: QueryClient; children: ReactNode }) {
  return (
    <BackendCtx.Provider value={backend}>
      <QueryClientProvider client={client}>
        <ReiniciarCacheConLaSesion backend={backend} />
        <RealtimeBridge backend={backend} />
        {children}
      </QueryClientProvider>
    </BackendCtx.Provider>
  )
}

export function useBackend(): Backend {
  const b = useContext(BackendCtx)
  if (!b) throw new Error('Falta BackendProvider')
  return b
}
export const useDb = (): Db => useBackend().db

export function useSession(): Session | null {
  const { auth } = useBackend()
  return useSyncExternalStore(auth.onChange, auth.getSession)
}

export type Perfil = {
  id: string
  first_name: string
  last_name: string
  nickname: string
  avatar_path: string | null
  updated_at: string
}

export function usePerfil() {
  const db = useDb()
  const sesion = useSession()
  const id = sesion?.user.id
  return useQuery({
    queryKey: ['profiles', id],
    enabled: Boolean(id),
    queryFn: async () => (await db.select<Perfil>('profiles', { eq: { id } }))[0] ?? null,
  })
}

/** Corre una acción asíncrona con estado de carga y error traducido. */
export function useAccion() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; value?: undefined }> => {
    setBusy(true)
    setError(null)
    try {
      return { ok: true, value: await fn() }
    } catch (e) {
      if (import.meta.env.DEV) console.warn(e)
      setError(mensajeDeError(e))
      return { ok: false }
    } finally {
      setBusy(false)
    }
  }, [])
  return { run, busy, error, setError }
}

/**
 * A qué pantalla de cuentas debe ir la sesión; null si puede entrar al juego. El 2FA es
 * opcional: solo se pide el código a quien lo activó en Ajustes.
 */
export function destinoSesion(s: Session | null): string | null {
  if (!s) return '/entrar'
  if (s.recovery) return '/restablecer'
  if (s.mfaPending) return '/2fa'
  return null
}
