import { forwardRef, useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

export const inputClass =
  'w-full rounded-control border border-line bg-surface-2 px-3 py-2.5 text-text placeholder:text-text-muted aria-[invalid=true]:border-[#f49a96] disabled:opacity-60'

type Base = { label: ReactNode; error?: string | undefined; hint?: ReactNode; className?: string }

function Ayuda({ id, hint, error }: { id: string; hint?: ReactNode; error?: string | undefined }) {
  return (
    <>
      {hint ? (
        <p id={`${id}-hint`} className="m-0 mt-1 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="m-0 mt-1 text-sm font-semibold text-[#f49a96]">
          {error}
        </p>
      ) : null}
    </>
  )
}

const describedBy = (id: string, hint?: ReactNode, error?: string) =>
  [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined

export const TextField = forwardRef<HTMLInputElement, Base & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>>(
  function TextField({ label, error, hint, className = '', id: idProp, ...rest }, ref) {
    const auto = useId()
    const id = idProp ?? auto
    return (
      <div className={className}>
        <label htmlFor={id} className="mb-1 block text-sm font-semibold text-text-soft">
          {label}
        </label>
        <input ref={ref} id={id} className={inputClass} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} {...rest} />
        <Ayuda id={id} hint={hint} error={error} />
      </div>
    )
  },
)

export function TextArea({ label, error, hint, className = '', ...rest }: Base & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-text-soft">
        {label}
      </label>
      <textarea id={id} rows={4} className={inputClass} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} {...rest} />
      <Ayuda id={id} hint={hint} error={error} />
    </div>
  )
}

export function SelectField({
  label,
  error,
  hint,
  className = '',
  options,
  ...rest
}: Base & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & { options: readonly { value: string; label: string }[] }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-text-soft">
        {label}
      </label>
      <select id={id} className={inputClass} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Ayuda id={id} hint={hint} error={error} />
    </div>
  )
}

export function CheckboxField({ label, error, className = '', ...rest }: Base & Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'type'>) {
  const id = useId()
  return (
    <div className={className}>
      <div className="flex min-h-11 items-center gap-3">
        <input id={id} type="checkbox" className="size-5 accent-[#f08a5d]" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...rest} />
        <label htmlFor={id} className="text-text-soft">
          {label}
        </label>
      </div>
      <Ayuda id={id} error={error} />
    </div>
  )
}

/** Resumen de errores que recibe el foco al enviar un formulario con problemas (spec §11.4). */
export function ErrorSummary({ errors, title = 'Revisa estos campos' }: { errors: string[]; title?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const clave = errors.join('|')
  useEffect(() => {
    if (clave) ref.current?.focus()
  }, [clave])
  if (errors.length === 0) return null
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="mb-4 rounded-control border border-[#f49a96]/60 bg-[#f49a96]/10 p-3">
      <p className="m-0 font-bold text-[#f49a96]">{title}</p>
      <ul className="m-0 mt-1 pl-5 text-sm text-text-soft">
        {errors.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </div>
  )
}

/** Mensaje de error general (no de un campo). */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="m-0 mb-4 rounded-control border border-[#f49a96]/60 bg-[#f49a96]/10 p-3 font-semibold text-[#f49a96]">
      {message}
    </p>
  )
}
