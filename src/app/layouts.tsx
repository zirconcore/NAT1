import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { Icon } from '@/ui/Icon'
import { StoredImage } from '@/ui/StoredImage'
import { destinoSesion, useBackend, usePerfil, useSession } from './backend-context'
import { DevPanel } from './DevPanel'

function BannerSinConexion() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  if (online) return null
  return (
    <div role="status" className="sticky top-0 z-50 bg-[#f0cb7e] px-4 py-2 text-center font-bold text-[#151315]">
      Sin conexión. Los cambios se guardarán cuando vuelva internet.
    </div>
  )
}

export function RootLayout() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.getElementById('contenido')?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-surface-2 focus:p-3">
        Saltar al contenido
      </a>
      <BannerSinConexion />
      <Outlet />
    </>
  )
}

export function Marca({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2 font-display text-xl font-semibold text-text no-underline">
      <span className="inline-flex size-9 items-center justify-center rounded-full border border-brasa/50 bg-brasa/10">
        <Icon name="forja" color="#f6a983" />
      </span>
      Grimorio
    </Link>
  )
}

/** Pantallas de cuentas: tarjeta centrada. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Grimorio`
  }, [title])
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8">
      <div className="mb-6">
        <Marca to="/entrar" />
      </div>
      <main id="contenido" tabIndex={-1} className="w-full max-w-md rounded-card border border-line bg-surface-1 p-5 outline-none sm:p-7">
        <h1 className="m-0 font-display text-2xl font-semibold">{title}</h1>
        {subtitle ? <p className="m-0 mt-1 text-text-muted">{subtitle}</p> : null}
        <div className="mt-5">{children}</div>
      </main>
      <footer className="mt-6 flex flex-wrap items-center justify-center gap-4 text-sm text-text-muted">
        <DevPanel />
        <Link to="/privacidad" className="underline">
          Privacidad
        </Link>
        <Link to="/creditos" className="underline">
          Créditos
        </Link>
      </footer>
    </div>
  )
}

/** Exige sesión completa (y el código del autenticador, si la cuenta tiene 2FA) para entrar al juego. */
export function RequireGame() {
  const sesion = useSession()
  const location = useLocation()
  const destino = destinoSesion(sesion)
  if (destino) return <Navigate to={destino} replace state={{ from: location.pathname }} />
  return <Outlet />
}

export function MenuUsuario() {
  const { auth } = useBackend()
  const perfil = usePerfil()
  const navigate = useNavigate()
  const nick = perfil.data?.nickname ?? ''
  return (
    <div className="flex items-center gap-2">
      <Link to="/ajustes" className="inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-text-soft hover:bg-surface-2">
        <StoredImage bucket="avatars" path={perfil.data?.avatar_path} alt="" fallback={nick || '?'} className="size-8 text-sm" />
        <span className="hidden font-semibold sm:inline">{nick}</span>
        <span className="sr-only">Ajustes de la cuenta</span>
      </Link>
      <button
        type="button"
        onClick={async () => {
          await auth.signOut()
          navigate('/entrar')
        }}
        className="min-h-11 rounded-control px-3 font-semibold text-text-muted hover:bg-surface-2"
      >
        Salir
      </button>
    </div>
  )
}
