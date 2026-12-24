import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { inputClass } from './form'

export type OpcionCombo = { value: string; label: string; hint?: string }

/** Minúsculas y sin tildes, para buscar «pocion» y encontrar «Poción». */
export const normalizar = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** Opciones que coinciden con lo escrito: primero las que empiezan igual, después las que lo contienen. */
export function filtrarOpciones(opciones: readonly OpcionCombo[], texto: string, max = 50): OpcionCombo[] {
  const q = normalizar(texto)
  if (!q) return opciones.slice(0, max)
  const empiezan: OpcionCombo[] = []
  const contienen: OpcionCombo[] = []
  for (const o of opciones) {
    const n = normalizar(`${o.label} ${o.hint ?? ''}`)
    if (normalizar(o.label).startsWith(q)) empiezan.push(o)
    else if (n.includes(q)) contienen.push(o)
  }
  return [...empiezan, ...contienen].slice(0, max)
}

type Base = {
  label: ReactNode
  options: readonly OpcionCombo[]
  placeholder?: string
  hint?: ReactNode
  error?: string | undefined
  className?: string
  disabled?: boolean
  /** Si se da, cuando lo escrito no coincide exacto con una opción aparece primero «Crear «texto»». */
  onCreate?: (texto: string) => void
  createLabel?: (texto: string) => string
  emptyText?: string
}

const CREAR = '__crear__'

/** Núcleo compartido: campo de texto que filtra una lista (patrón combobox de ARIA). */
function useCombo({ options, onCreate }: Pick<Base, 'options' | 'onCreate'>, excluir: ReadonlySet<string>) {
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const visibles = useMemo(() => filtrarOpciones(options.filter((o) => !excluir.has(o.value)), texto), [options, excluir, texto])
  const exacta = options.some((o) => normalizar(o.label) === normalizar(texto))
  const conCrear = Boolean(onCreate && texto.trim() && !exacta)
  const filas: OpcionCombo[] = conCrear ? [{ value: CREAR, label: texto.trim() }, ...visibles] : visibles
  return { texto, setTexto, abierto, setAbierto, activo: Math.min(activo, Math.max(0, filas.length - 1)), setActivo, filas }
}

function Lista({
  id,
  filas,
  activo,
  elegir,
  createLabel,
  emptyText,
}: {
  id: string
  filas: OpcionCombo[]
  activo: number
  elegir: (o: OpcionCombo) => void
  createLabel: (t: string) => string
  emptyText: string
}) {
  return (
    <ul id={id} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-control border border-line bg-surface-1 p-1 shadow-lg">
      {filas.length === 0 ? <li className="px-3 py-2 text-sm text-text-muted">{emptyText}</li> : null}
      {filas.map((o, i) => (
        <li
          key={o.value}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === activo}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => elegir(o)}
          className={`cursor-pointer rounded-[8px] px-3 py-2 ${i === activo ? 'bg-surface-2 text-text' : 'text-text-soft'}`}
        >
          {o.value === CREAR ? <span className="font-semibold text-brasa-ink">{createLabel(o.label)}</span> : o.label}
          {o.hint && o.value !== CREAR ? <span className="ml-2 text-sm text-text-muted">{o.hint}</span> : null}
        </li>
      ))}
    </ul>
  )
}

function teclas(
  e: KeyboardEvent<HTMLInputElement>,
  c: ReturnType<typeof useCombo>,
  elegir: (o: OpcionCombo) => void,
  alEscape: () => void,
) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (!c.abierto) c.setAbierto(true)
    else c.setActivo(Math.min(c.filas.length - 1, c.activo + 1))
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    c.setActivo(Math.max(0, c.activo - 1))
  } else if (e.key === 'Enter') {
    const o = c.filas[c.activo]
    if (c.abierto && o) {
      e.preventDefault()
      elegir(o)
    }
  } else if (e.key === 'Escape') {
    if (c.abierto) {
      e.preventDefault()
      e.stopPropagation()
      alEscape()
    }
  }
}

/** Lista con buscador: se escribe y la lista se filtra al instante. */
export function Combobox({
  label,
  options,
  value,
  onChange,
  placeholder = 'Escribe para buscar',
  hint,
  error,
  className = '',
  disabled,
  onCreate,
  createLabel = (t) => `Crear «${t}»`,
  emptyText = 'No hay coincidencias',
  allowClear,
}: Base & { value: string | null; onChange: (v: string | null) => void; allowClear?: boolean }) {
  const id = useId()
  const sin = useMemo(() => new Set<string>(), [])
  const c = useCombo({ options, onCreate }, sin)
  const actual = options.find((o) => o.value === value)
  const elegir = (o: OpcionCombo) => {
    if (o.value === CREAR) onCreate?.(o.label)
    else onChange(o.value)
    c.setTexto('')
    c.setAbierto(false)
  }
  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-text-soft">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={c.abierto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={c.abierto && c.filas.length > 0 ? `${id}-lista-${c.activo}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined}
          autoComplete="off"
          disabled={disabled}
          className={`${inputClass} ${allowClear ? 'pr-11' : ''}`}
          placeholder={actual ? actual.label : placeholder}
          value={c.abierto ? c.texto : (actual?.label ?? '')}
          onFocus={() => {
            c.setTexto('')
            c.setAbierto(true)
          }}
          onBlur={() => c.setAbierto(false)}
          onChange={(e) => {
            c.setTexto(e.target.value)
            c.setActivo(0)
            c.setAbierto(true)
          }}
          onKeyDown={(e) => teclas(e, c, elegir, () => c.setAbierto(false))}
        />
        {allowClear && value && !disabled ? (
          <button type="button" onClick={() => onChange(null)} className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-control text-lg text-text-muted hover:bg-surface-1 hover:text-text" aria-label="Quitar selección">
            ×
          </button>
        ) : null}
      </div>
      {c.abierto ? <Lista id={`${id}-lista`} filas={c.filas} activo={c.activo} elegir={elegir} createLabel={createLabel} emptyText={emptyText} /> : null}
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
    </div>
  )
}

/** Varias opciones con buscador: las elegidas quedan como etiquetas que se pueden quitar. */
export function MultiCombobox({
  label,
  options,
  values,
  onChange,
  placeholder = 'Escribe para agregar',
  hint,
  error,
  className = '',
  disabled,
  onCreate,
  createLabel = (t) => `Crear «${t}»`,
  emptyText = 'No hay coincidencias',
}: Base & { values: readonly string[]; onChange: (v: string[]) => void }) {
  const id = useId()
  const elegidas = useMemo(() => new Set(values), [values])
  const c = useCombo({ options, onCreate }, elegidas)
  const input = useRef<HTMLInputElement>(null)
  const elegir = (o: OpcionCombo) => {
    if (o.value === CREAR) onCreate?.(o.label)
    else onChange([...values, o.value])
    c.setTexto('')
    c.setActivo(0)
  }
  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-text-soft">
        {label}
      </label>
      {values.length > 0 ? (
        <ul className="m-0 mb-2 flex list-none flex-wrap gap-2 p-0" aria-label={typeof label === 'string' ? `${label}: elegidas` : 'Elegidas'}>
          {values.map((v) => {
            const o = options.find((x) => x.value === v)
            const nombre = o?.label ?? v
            return (
              <li key={v} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pr-1 pl-3 text-sm">
                {nombre}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange(values.filter((x) => x !== v))
                    input.current?.focus()
                  }}
                  className="inline-flex size-7 items-center justify-center rounded-full text-text-muted hover:bg-surface-1 hover:text-text"
                  aria-label={`Quitar ${nombre}`}
                >
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={c.abierto}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={c.abierto && c.filas.length > 0 ? `${id}-lista-${c.activo}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        autoComplete="off"
        disabled={disabled}
        className={inputClass}
        placeholder={placeholder}
        value={c.texto}
        onFocus={() => c.setAbierto(true)}
        onBlur={() => c.setAbierto(false)}
        onChange={(e) => {
          c.setTexto(e.target.value)
          c.setActivo(0)
          c.setAbierto(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Backspace' && !c.texto && values.length > 0) onChange(values.slice(0, -1))
          else teclas(e, c, elegir, () => c.setAbierto(false))
        }}
      />
      {c.abierto ? <Lista id={`${id}-lista`} filas={c.filas} activo={c.activo} elegir={elegir} createLabel={createLabel} emptyText={emptyText} /> : null}
      {hint ? (
        <p id={`${id}-hint`} className="m-0 mt-1 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? <p className="m-0 mt-1 text-sm font-semibold text-[#f49a96]">{error}</p> : null}
    </div>
  )
}
