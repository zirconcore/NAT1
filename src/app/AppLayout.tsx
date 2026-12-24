import { NavLink, Outlet } from 'react-router'
import { Transicion } from '@/ui/motion'
import { DevPanel } from './DevPanel'
import { Marca, MenuUsuario } from './layouts'

/** Inicio y ajustes: cabecera simple. */
export function AppLayout() {
  const enlace = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center rounded-control px-3 font-semibold ${isActive ? 'bg-surface-2 text-text' : 'text-text-muted hover:text-text'}`
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-sidebar/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2">
          <Marca />
          <nav aria-label="Principal" className="ml-2 flex gap-1">
            <NavLink to="/" end className={enlace}>
              Mesas
            </NavLink>
            <NavLink to="/ajustes" className={enlace}>
              Ajustes
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <DevPanel />
            <MenuUsuario />
          </div>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none">
        <Transicion>
          <Outlet />
        </Transicion>
      </main>
    </div>
  )
}
