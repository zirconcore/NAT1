import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type Tipo = 'ok' | 'error' | 'info'
type Toast = { id: number; texto: string; tipo: Tipo }
type Ctx = { toast: (texto: string, tipo?: Tipo) => void; anunciar: (texto: string) => void }

const ToastCtx = createContext<Ctx>({ toast: () => {}, anunciar: () => {} })

const COLORES: Record<Tipo, string> = { ok: '#86dcc0', error: '#f49a96', info: '#98c9f6' }

/** Toasts y una región aria-live global para avisos (Realtime, acciones). */
function ToastItem({ t }: { t: Toast }) {
  return (
    <div
      data-toast
      className="toast pointer-events-auto max-w-md rounded-control border bg-surface-2 px-4 py-3 font-semibold shadow-lg"
      style={{ borderColor: COLORES[t.tipo], color: COLORES[t.tipo] }}
    >
      {t.texto}
    </div>
  )
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Toast[]>([])
  const [anuncio, setAnuncio] = useState('')
  const toast = useCallback((texto: string, tipo: Tipo = 'ok') => {
    const id = Date.now() + Math.random()
    setLista((l) => [...l.slice(-3), { id, texto, tipo }])
    setAnuncio(texto)
    window.setTimeout(() => setLista((l) => l.filter((t) => t.id !== id)), 4500)
  }, [])
  const anunciar = useCallback((texto: string) => setAnuncio(texto), [])
  const valor = useMemo(() => ({ toast, anunciar }), [toast, anunciar])
  return (
    <ToastCtx.Provider value={valor}>
      {children}
      <div aria-live="polite" role="status" className="sr-only">
        {anuncio}
      </div>
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6">
        {lista.map((t) => (
          <ToastItem key={t.id} t={t} />
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)
