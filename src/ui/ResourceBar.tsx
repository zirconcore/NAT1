import type { RecursoCalculado } from '@/domain/rules/sheet'
import { NumeroAnimado } from './motion'
import { aclarar } from '@/lib/color'

export function ResourceBar({ recurso }: { recurso: RecursoCalculado }) {
  const color = { fill: recurso.color, ink: aclarar(recurso.color) }
  const porcentaje = recurso.max > 0 ? Math.min(100, Math.max(0, (recurso.actual / recurso.max) * 100)) : 0
  return (
    <div className="rounded-card border border-line bg-surface-1 px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-bold" style={{ color: color.ink }}>
          {recurso.name}
        </span>
        <span className="font-display text-xl font-bold tabular-nums">
          <NumeroAnimado valor={recurso.actual} /> / {recurso.max}
        </span>
      </div>
      <div aria-hidden="true" className="mt-2 h-2 rounded-full bg-track">
        <div className="h-2 rounded-full" style={{ width: `${porcentaje}%`, background: color.fill }} />
      </div>
    </div>
  )
}
