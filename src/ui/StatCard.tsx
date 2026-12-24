import { formatoBono } from '@/domain/rules/format'
import type { LineaPrincipal } from '@/domain/rules/sheet'
import { colorEstadistica, tinte } from './tokens'

export function StatCard({ linea }: { linea: LineaPrincipal }) {
  const { tone, ink } = colorEstadistica(linea.indice)
  const borde = tinte(tone, 0.32)
  return (
    <article className="flex flex-col gap-2.5 rounded-card border p-4" style={{ background: tinte(tone, 0.07), borderColor: borde }}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-11 flex-none place-items-center rounded-full border-[1.5px] text-[13px] font-bold tracking-wide"
          style={{ borderColor: ink, color: ink }}
        >
          {linea.abbr}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="m-0 font-display text-lg font-semibold">{linea.name}</h3>
          <p className="m-0 text-[13px] text-text-muted">base {linea.base}</p>
        </div>
        <p className="m-0 font-display text-3xl font-bold tabular-nums" style={{ color: ink }}>
          <span className="sr-only">Suma al dado </span>
          {formatoBono(linea.sumaAlDado)}
        </p>
      </div>
      {linea.secundarias.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 border-t p-0 pt-2" style={{ borderColor: borde }}>
          {linea.secundarias.map((s) => (
            <li key={s.key} className="flex justify-between text-sm">
              <span className="text-text-soft">
                {s.name} · {s.base}
              </span>
              <span className="font-bold tabular-nums">{formatoBono(s.sumaAlDado)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}
