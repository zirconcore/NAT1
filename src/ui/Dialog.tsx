import { useEffect, useId, useRef, type ReactNode } from 'react'

/**
 * Diálogo modal nativo (<dialog> con showModal): atrapa el foco, cierra con Escape y devuelve
 * el foco al cerrar. En el celular se presenta como hoja inferior (spec §11.3).
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={`hoja-dialogo m-0 mt-auto w-full max-w-none rounded-t-[18px] border border-line bg-surface-1 p-0 text-text sm:m-auto sm:rounded-card ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
    >
      {open ? (
        <div className="max-h-[85dvh] overflow-y-auto p-5">
          <div className="mb-4 flex items-start gap-3">
            <h2 id={id} className="m-0 font-display text-xl font-semibold">
              {title}
            </h2>
            <button type="button" onClick={onClose} className="ml-auto inline-flex size-11 items-center justify-center rounded-control text-text-muted hover:bg-surface-2" aria-label="Cerrar">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  )
}

/** Confirmación simple con un botón de peligro. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  busy,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  body: ReactNode
  confirmLabel: string
  busy?: boolean
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <div className="text-text-soft">{body}</div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded-control border border-line px-4 font-bold text-text-soft">
          Cancelar
        </button>
        <button type="button" disabled={busy} onClick={onConfirm} className="min-h-11 rounded-control bg-[#f49a96] px-4 font-bold text-[#151315] disabled:opacity-60">
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  )
}
