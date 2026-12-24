import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { useAccion, useDb } from '@/app/backend-context'
import { DevPanel } from '@/app/DevPanel'
import { MenuUsuario } from '@/app/layouts'
import { Dialog } from '@/ui/Dialog'
import { Transicion } from '@/ui/motion'
import { Icon, type IconName } from '@/ui/Icon'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import { useMesa, type MesaCtx } from './contexto'
import { PanelEventos } from './Eventos'

export type ItemNav = { to: string; label: string; icon: IconName; color: string }

/** Navegación según el rol y el estado del personaje (spec §10). */
export function navegacion(ctx: MesaCtx): { items: ItemNav[]; abajo: number } {
  const base = `/mesa/${ctx.mesa.id}`
  if (ctx.rol === 'master') {
    const items: ItemNav[] = [
      { to: `${base}/panel`, label: 'Panel', icon: 'panel', color: sectionColors.hoja },
      { to: `${base}/turnos`, label: 'Turnos', icon: 'turnos', color: '#f0cb7e' },
      { to: `${base}/glosario/habilidades`, label: 'Habilidades', icon: 'habilidades', color: sectionColors.habilidades },
      { to: `${base}/glosario/items`, label: 'Ítems', icon: 'equipo', color: sectionColors.equipo },
      { to: `${base}/aprobaciones`, label: 'Aprobaciones', icon: 'check', color: '#86dcc0' },
      { to: `${base}/glosario/razas`, label: 'Razas', icon: 'raza', color: sectionColors.informacion },
      { to: `${base}/glosario/npcs`, label: 'NPC', icon: 'mascara', color: sectionColors.conocidos },
      { to: `${base}/glosario/notas`, label: 'Notas', icon: 'pergamino', color: sectionColors.misiones },
      { to: `${base}/misiones`, label: 'Misiones', icon: 'misiones', color: sectionColors.misiones },
      { to: `${base}/grupos`, label: 'Grupos', icon: 'grupo', color: '#c9b2f5' },
      { to: `${base}/negocios`, label: 'Negocios', icon: 'negocio', color: '#f0cb7e' },
      { to: `${base}/miembros`, label: 'Miembros', icon: 'conocidos', color: sectionColors.conocidos },
      { to: `${base}/historial`, label: 'Historial', icon: 'historial', color: '#c9b8f0' },
      { to: `${base}/configurar`, label: 'Reglas', icon: 'engranaje', color: sectionColors.armorClass },
    ]
    if (!ctx.mesa.setup_completed_at) return { items: items.filter((i) => /configurar|miembros/.test(i.to)), abajo: 2 }
    return { items, abajo: 4 }
  }
  const pj = ctx.miPersonaje
  if (!ctx.mesa.setup_completed_at) return { items: [{ to: `${base}/grupo`, label: 'Compañeros', icon: 'conocidos', color: sectionColors.conocidos }], abajo: 1 }
  if (!pj || pj.status !== 'approved')
    return {
      items: [
        { to: `${base}/crear-personaje`, label: 'Mi personaje', icon: 'hoja', color: sectionColors.hoja },
        { to: `${base}/grupo`, label: 'Compañeros', icon: 'conocidos', color: sectionColors.conocidos },
      ],
      abajo: 2,
    }
  const m = ctx.config?.modules
  const items: ItemNav[] = [
    { to: `${base}/hoja/general`, label: 'General', icon: 'hoja', color: sectionColors.hoja },
    { to: `${base}/hoja/habilidades`, label: 'Habilidades', icon: 'habilidades', color: sectionColors.habilidades },
    { to: `${base}/turnos`, label: 'Turnos', icon: 'turnos', color: '#f0cb7e' },
    { to: `${base}/hoja/equipo`, label: 'Equipo', icon: 'equipo', color: sectionColors.equipo },
    { to: `${base}/hoja/inventario`, label: 'Inventario', icon: 'inventario', color: sectionColors.inventario },
    ...(m?.missions ? [{ to: `${base}/hoja/misiones`, label: 'Misiones', icon: 'misiones' as const, color: sectionColors.misiones }] : []),
    { to: `${base}/hoja/informacion`, label: 'Información', icon: 'informacion', color: sectionColors.informacion },
    { to: `${base}/hoja/conocidos`, label: 'Conocidos', icon: 'conocidos', color: sectionColors.conocidos },
    { to: `${base}/hoja/secundarias`, label: 'Secundarias', icon: 'estadisticas', color: sectionColors.armorClass },
    { to: `${base}/grupo`, label: 'Compañeros', icon: 'conocidos', color: sectionColors.conocidos },
    { to: `${base}/grupos`, label: 'Grupos', icon: 'grupo', color: '#c9b2f5' },
    { to: `${base}/negocios`, label: 'Negocios', icon: 'negocio', color: '#f0cb7e' },
  ]
  return { items, abajo: 4 }
}

/** Botón del máster para abrir o cerrar la mesa entre sesiones (objetivo 6). */
function ControlMesa() {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  if (ctx.rol !== 'master' || !ctx.mesa.setup_completed_at) return null
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={accion.busy}
        onClick={async () => {
          const r = await accion.run(() => db.rpc('set_mesa_open', { p_mesa: ctx.mesa.id, p_open: ctx.cerrada }))
          if (r.ok) {
            toast(ctx.cerrada ? 'Mesa abierta.' : 'Mesa cerrada: solo se puede mirar.')
            await qc.invalidateQueries({ queryKey: ['mesas', ctx.mesa.id] })
          }
        }}
        className="flex min-h-11 w-full items-center gap-3 rounded-control border border-line px-3 font-semibold text-text-soft hover:bg-surface-2 disabled:opacity-60"
      >
        <Icon name={ctx.cerrada ? 'candadoAbierto' : 'candado'} color={ctx.cerrada ? '#86dcc0' : '#f0cb7e'} />
        {ctx.cerrada ? 'Abrir mesa' : 'Cerrar mesa'}
      </button>
      {accion.error ? (
        <p role="alert" className="m-0 text-sm font-semibold text-[#f49a96]">
          {accion.error}
        </p>
      ) : null}
    </div>
  )
}

/** Aviso para todos mientras la mesa está cerrada. */
function AvisoCerrada() {
  const ctx = useMesa()
  if (!ctx.cerrada) return null
  return (
    <p role="status" data-mesa-cerrada className="m-0 mb-4 flex items-center gap-2 rounded-control border border-[#f0cb7e]/60 bg-[#f0cb7e]/10 p-3 font-semibold text-[#f0cb7e]">
      <Icon name="candado" color="#f0cb7e" />
      {ctx.rol === 'master'
        ? 'La mesa está cerrada: puedes preparar contenido, pero nadie cambia los personajes hasta que la abras.'
        : 'La mesa está cerrada: solo puedes mirar hasta que el máster la abra.'}
    </p>
  )
}

function Enlace({ item, compacto }: { item: ItemNav; compacto?: boolean }) {
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        compacto
          ? `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-control px-1 text-[13px] font-semibold ${isActive ? 'bg-surface-2 text-text' : 'text-text-muted'}`
          : `flex min-h-11 items-center gap-3 rounded-control px-3 font-semibold ${isActive ? 'bg-surface-2 text-text' : 'text-text-muted hover:bg-surface-2/60 hover:text-text'}`
      }
    >
      <Icon name={item.icon} color={item.color} />
      <span className={compacto ? 'max-w-full truncate' : ''}>{item.label}</span>
    </NavLink>
  )
}

export function MesaShell({ children }: { children: ReactNode }) {
  const ctx = useMesa()
  const { items, abajo } = navegacion(ctx)
  const { pathname } = useLocation()
  // El menú "Más" se cierra solo al navegar: queda abierto mientras la ruta sea la misma.
  const [masEn, setMasEn] = useState<string | null>(null)
  const mas = masEn === pathname
  const setMas = (v: boolean) => setMasEn(v ? pathname : null)
  const principales = items.slice(0, abajo)
  const resto = items.slice(abajo)
  return (
    <div className="min-h-dvh sm:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 flex-none flex-col gap-1 overflow-y-auto border-r border-line bg-sidebar p-3 sm:flex lg:w-64">
        <Link to="/" className="mb-1 inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-semibold text-text-muted hover:text-text">
          ← Mis mesas
        </Link>
        <p className="m-0 mb-2 px-2 font-display text-xl font-semibold leading-tight">{ctx.mesa.name}</p>
        <div className="mb-2">
          <ControlMesa />
        </div>
        <nav aria-label="Mesa" className="flex flex-col gap-0.5">
          {items.map((i) => (
            <Enlace key={i.to} item={i} />
          ))}
        </nav>
        <div className="mt-auto flex flex-col items-start gap-2 pt-3">
          <DevPanel />
          <MenuUsuario />
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-sidebar/95 px-3 py-1.5 backdrop-blur sm:hidden">
          <Link to="/" className="inline-flex min-h-11 items-center px-1 text-text-muted" aria-label="Mis mesas">
            <span aria-hidden="true">←</span>
          </Link>
          <p className="m-0 min-w-0 flex-1 truncate font-display text-lg font-semibold">{ctx.mesa.name}</p>
          <DevPanel compacto />
          <MenuUsuario />
        </header>
        <div className="lg:flex">
          <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-28 pt-5 outline-none sm:px-6 sm:pb-10">
            <AvisoCerrada />
            <Transicion>{children}</Transicion>
            <div className="mt-10 hidden border-t border-line pt-6 sm:block lg:hidden">
              <PanelEventos />
            </div>
          </main>
          <aside aria-label="Contexto" className="hidden w-80 flex-none border-l border-line p-4 lg:block">
            <PanelEventos />
          </aside>
        </div>
      </div>
      <nav aria-label="Mesa (atajos)" className="fixed inset-x-0 bottom-0 z-30 flex gap-1 border-t border-line bg-sidebar/95 px-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] pt-1 backdrop-blur sm:hidden">
        {principales.map((i) => (
          <Enlace key={i.to} item={i} compacto />
        ))}
        <button
          type="button"
          onClick={() => setMas(true)}
          className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-control text-[13px] font-semibold text-text-muted"
        >
          <Icon name="mas" />
          Más
        </button>
      </nav>
      <Dialog open={mas} onClose={() => setMas(false)} title="Más opciones">
        <div className="mb-3">
          <ControlMesa />
        </div>
        <nav aria-label="Más secciones" className="flex flex-col gap-1">
          {resto.map((i) => (
            <Enlace key={i.to} item={i} />
          ))}
          <Link to="/" className="flex min-h-11 items-center gap-3 rounded-control px-3 font-semibold text-text-muted">
            <Icon name="mesas" /> Mis mesas
          </Link>
        </nav>
        <div className="mt-5 lg:hidden">
          <PanelEventos />
        </div>
      </Dialog>
    </div>
  )
}
