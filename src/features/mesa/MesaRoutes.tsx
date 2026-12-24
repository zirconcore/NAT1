import { useEffect } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { NoEncontrado } from '@/app/routes/Legal'
import { mensajeDeError } from '@/lib/errors'
import { EmptyState, ErrorBox, Loading } from '@/ui/misc'
import { MesaContext, useCargarMesa, useMesa } from './contexto'
import { MesaShell } from './MesaShell'
import { Miembros } from './Miembros'
import { Historial } from './Historial'
import { Turnos } from '@/features/turnos/Turnos'
import { Grupos } from '@/features/grupos/Grupos'
import { Negocios } from '@/features/negocios/Negocios'
import { Asistente } from '@/features/plantillas/Asistente'
import { Panel } from '@/features/glosarios/Panel'
import { GlosarioHabilidades } from '@/features/glosarios/Habilidades'
import { GlosarioItems } from '@/features/glosarios/Items'
import { GlosarioRazas } from '@/features/glosarios/Razas'
import { GlosarioNpcs } from '@/features/glosarios/Npcs'
import { GlosarioNotas } from '@/features/glosarios/Notas'
import { Misiones } from '@/features/glosarios/Misiones'
import { Aprobaciones } from '@/features/personaje/Aprobaciones'
import { CrearPersonaje } from '@/features/personaje/CrearPersonaje'
import { Hoja } from '@/features/personaje/Hoja'
import { Grupo } from '@/features/personaje/Grupo'

function Inicio() {
  const ctx = useMesa()
  const base = `/mesa/${ctx.mesa.id}`
  if (ctx.rol === 'master') return <Navigate to={ctx.mesa.setup_completed_at ? `${base}/panel` : `${base}/configurar`} replace />
  if (!ctx.mesa.setup_completed_at)
    return <EmptyState title="El máster está preparando la mesa" body="Cuando termine de configurar las reglas podrás crear tu personaje." />
  if (!ctx.miPersonaje || ctx.miPersonaje.status !== 'approved') return <Navigate to={`${base}/crear-personaje`} replace />
  return <Navigate to={`${base}/hoja/general`} replace />
}

function SoloMaster({ children }: { children: React.ReactNode }) {
  const ctx = useMesa()
  if (ctx.rol !== 'master') return <Navigate to={`/mesa/${ctx.mesa.id}`} replace />
  if (!ctx.mesa.setup_completed_at && !/configurar|miembros/.test(window.location.pathname)) return <Navigate to={`/mesa/${ctx.mesa.id}/configurar`} replace />
  return <>{children}</>
}

function SoloJugador({ children }: { children: React.ReactNode }) {
  const ctx = useMesa()
  if (ctx.rol !== 'player' || !ctx.mesa.setup_completed_at) return <Navigate to={`/mesa/${ctx.mesa.id}`} replace />
  return <>{children}</>
}

export function MesaRoutes() {
  const { mesaId = '' } = useParams()
  const { ctx, cargando, noExiste, error } = useCargarMesa(mesaId)
  useEffect(() => {
    if (ctx) document.title = `${ctx.mesa.name} · Grimorio`
  }, [ctx])
  if (error) return <ErrorBox message={mensajeDeError(error)} onRetry={() => window.location.reload()} />
  if (noExiste) return <NoEncontrado />
  if (cargando || !ctx) return <Loading />
  const m = (el: React.ReactNode) => <SoloMaster>{el}</SoloMaster>
  const j = (el: React.ReactNode) => <SoloJugador>{el}</SoloJugador>
  return (
    <MesaContext.Provider value={ctx}>
      <MesaShell>
        <Routes>
          <Route index element={<Inicio />} />
          <Route path="configurar" element={m(<Asistente />)} />
          <Route path="panel" element={m(<Panel />)} />
          <Route path="glosario/habilidades" element={m(<GlosarioHabilidades />)} />
          <Route path="glosario/items" element={m(<GlosarioItems />)} />
          <Route path="glosario/razas" element={m(<GlosarioRazas />)} />
          <Route path="glosario/npcs" element={m(<GlosarioNpcs />)} />
          <Route path="glosario/notas" element={m(<GlosarioNotas />)} />
          <Route path="aprobaciones" element={m(<Aprobaciones />)} />
          <Route path="misiones" element={m(<Misiones />)} />
          <Route path="miembros" element={m(<Miembros />)} />
          <Route path="historial" element={m(<Historial />)} />
          <Route path="personaje/:characterId/:tab?" element={m(<Hoja />)} />
          <Route path="crear-personaje" element={j(<CrearPersonaje />)} />
          <Route path="hoja/:tab?" element={j(<Hoja />)} />
          <Route path="grupo" element={<Grupo />} />
          <Route path="turnos" element={<Turnos />} />
          <Route path="grupos" element={<Grupos />} />
          <Route path="negocios" element={<Negocios />} />
          <Route path="*" element={<NoEncontrado />} />
        </Routes>
      </MesaShell>
    </MesaContext.Provider>
  )
}
