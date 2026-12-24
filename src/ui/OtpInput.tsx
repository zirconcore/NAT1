import { useId } from 'react'

/** Un solo input numérico con aspecto de 6 casillas (spec §11.4). */
export function OtpInput({
  label = 'Código de 6 dígitos',
  value,
  onChange,
  error,
  autoFocus,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  error?: string | undefined
  autoFocus?: boolean
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-text-soft">
        {label}
      </label>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="otp w-full max-w-[18rem] rounded-control border border-line bg-surface-2 py-3 font-display text-2xl tabular-nums tracking-[0.6em] text-text"
        style={{ paddingLeft: '0.9em' }}
      />
      {error ? (
        <p id={`${id}-error`} className="m-0 mt-1 text-sm font-semibold text-[#f49a96]">
          {error}
        </p>
      ) : null}
    </div>
  )
}
