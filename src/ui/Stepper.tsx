import { useId } from 'react'

/** Contador con − y + y entrada numérica; anuncia el valor (spec §11.4). */
export function Stepper({
  label,
  value,
  onChange,
  min = -999,
  max = 999,
  color = '#f0ebe6',
  disabled,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  color?: string
  disabled?: boolean
}) {
  const id = useId()
  const fijar = (v: number) => onChange(Math.max(min, Math.min(max, Number.isFinite(v) ? Math.trunc(v) : min)))
  const boton =
    'inline-flex size-11 items-center justify-center rounded-control border border-line bg-surface-2 text-xl font-bold disabled:opacity-40'
  return (
    <div className="flex items-center gap-2">
      <button type="button" className={boton} aria-label={`${label}, ${value}. Disminuir`} disabled={disabled || value <= min} onClick={() => fijar(value - 1)}>
        −
      </button>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => fijar(Number(e.target.value))}
        className="h-11 w-16 rounded-control border border-line bg-surface-1 text-center font-display text-lg tabular-nums"
        style={{ color }}
      />
      <button type="button" className={boton} aria-label={`${label}, ${value}. Aumentar`} disabled={disabled || value >= max} onClick={() => fijar(value + 1)}>
        +
      </button>
      <span className="sr-only" aria-live="polite">
        {`${label}: ${value}`}
      </span>
    </div>
  )
}
