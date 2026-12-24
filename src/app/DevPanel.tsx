import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Dialog } from '@/ui/Dialog'
import { useBackend } from './backend-context'

/** Solo en desarrollo (DEV_TOOLS=1 en la API): los correos enviados y los códigos TOTP de cada cuenta. */
export function DevPanel({ compacto }: { compacto?: boolean }) {
  const { dev } = useBackend()
  const [abierto, setAbierto] = useState(false)
  const qc = useQueryClient()
  const buzon = useQuery({ queryKey: ['dev', 'buzon'], enabled: Boolean(dev), queryFn: () => dev?.mailbox() ?? [] })
  const totp = useQuery({
    queryKey: ['dev', 'totp'],
    enabled: Boolean(dev) && abierto,
    refetchInterval: abierto ? 5000 : false,
    queryFn: () => dev?.totpCodes() ?? [],
  })
  useEffect(() => dev?.onMailbox(() => void qc.invalidateQueries({ queryKey: ['dev', 'buzon'] })), [dev, qc])
  if (!dev) return null
  const n = buzon.data?.length ?? 0
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="min-h-11 whitespace-nowrap rounded-full border border-dashed border-cielo-ink px-3 text-sm font-bold text-cielo-ink"
      >
        {compacto ? <span aria-hidden="true">✉</span> : null}
        <span className={compacto ? 'sr-only' : ''}>Buzón dev{n > 0 ? ` (${n})` : ''}</span>
      </button>
      <Dialog open={abierto} onClose={() => setAbierto(false)} title="Buzón de desarrollo" wide>
        <p className="m-0 mb-3 text-sm text-text-muted">
          Desarrollo: aquí llega lo que en producción iría por correo. La base es la de tu API local (PGlite en la carpeta .data).
        </p>
        <h3 className="m-0 mb-2 font-display text-lg">Mensajes</h3>
        {n === 0 ? <p className="text-text-muted">No hay mensajes.</p> : null}
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Mensajes del buzón">
          {buzon.data?.map((m) => (
            <li key={m.id} data-mensaje={m.to} className="rounded-control border border-line bg-surface-2 p-3">
              <p className="m-0 text-sm text-text-muted">
                Correo para <strong className="text-text-soft">{m.to}</strong> · {m.subject}
              </p>
              <p className="m-0 mt-1 break-words">
                {m.body.split(/(https?:\/\/\S+)/).map((parte, i) =>
                  /^https?:\/\//.test(parte) ? (
                    <a key={i} href={parte} className="font-semibold text-cielo-ink underline">
                      Abrir enlace
                    </a>
                  ) : (
                    <span key={i}>{parte}</span>
                  ),
                )}
              </p>
            </li>
          ))}
        </ul>
        <h3 className="m-0 mb-2 mt-5 font-display text-lg">Códigos TOTP actuales</h3>
        <p className="m-0 mb-2 text-sm text-text-muted">También puedes escanear el QR con tu app autenticadora.</p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {totp.data?.map((t) => (
            <li key={t.email} className="flex justify-between gap-3 text-sm">
              <span>
                {t.nickname} · {t.email}
              </span>
              <code className="font-bold tabular-nums text-jade-ink">{t.code}</code>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => void dev.clearMailbox()} className="min-h-11 rounded-control border border-line px-4 font-bold">
            Vaciar buzón
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('¿Borrar todas las cuentas, mesas y archivos de la base local?')) void dev.reset()
            }}
            className="min-h-11 rounded-control border border-[#f49a96] px-4 font-bold text-[#f49a96]"
          >
            Borrar datos locales
          </button>
        </div>
      </Dialog>
    </>
  )
}
