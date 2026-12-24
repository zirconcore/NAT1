import type { ReactNode } from 'react'
import { Link } from 'react-router'

export function PageHeader({ title, subtitle, actions, color }: { title: string; subtitle?: ReactNode; actions?: ReactNode; color?: string }) {
  return (
    <header className="mb-5 flex flex-wrap items-end gap-3">
      <div className="min-w-0">
        <h1 className="m-0 font-display text-2xl font-semibold sm:text-3xl" style={color ? { color } : undefined}>
          {title}
        </h1>
        {subtitle ? <p className="m-0 mt-1 text-text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="ml-auto flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-line bg-surface-1 p-4 ${className}`}>{children}</div>
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line p-6 text-center">
      <p className="m-0 font-display text-lg font-semibold">{title}</p>
      {body ? <p className="m-0 mt-1 text-text-muted">{body}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  )
}

export function Badge({ children, color = '#b3aaa3' }: { children: ReactNode; color?: string }) {
  return (
    <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-semibold" style={{ borderColor: color, color }}>
      {children}
    </span>
  )
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <p role="status" className="m-0 p-6 text-center text-text-muted">
      {label}
    </p>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-card border border-[#f49a96]/60 bg-[#f49a96]/10 p-4">
      <p className="m-0 font-semibold text-[#f49a96]">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-control border border-[#f49a96] px-4 font-bold text-[#f49a96]">
          Reintentar
        </button>
      ) : null}
    </div>
  )
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="font-semibold text-brasa-ink underline decoration-brasa/50 underline-offset-4 hover:decoration-brasa-ink">
      {children}
    </Link>
  )
}

/** Texto claro u oscuro según la luminancia del fondo (colores de tiers de la configuración). */
export function textoSobre(hex: string): string {
  const h = hex.replace('#', '')
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const l = 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0)
  return l > 0.25 ? '#151315' : '#f0ebe6'
}

export function TierBadge({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex min-w-7 items-center justify-center rounded-md px-2 py-0.5 text-sm font-bold" style={{ background: color, color: textoSobre(color) }}>
      {name}
    </span>
  )
}

/**
 * Desactiva todos los controles de adentro (botones, campos) cuando la mesa está cerrada. Los
 * enlaces siguen funcionando, así que se puede seguir mirando.
 */
export function SoloLectura({ activo, children }: { activo: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={activo} aria-disabled={activo || undefined} className="m-0 min-w-0 border-0 p-0">
      {children}
    </fieldset>
  )
}
