import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { destinoSesion, useAccion, useBackend, useSession } from '@/app/backend-context'
import { AuthLayout } from '@/app/layouts'
import type { TotpEnrollment } from '@/data/backend'
import { Button } from '@/ui/Button'
import { CheckboxField, FormError, TextField } from '@/ui/form'
import { OtpInput } from '@/ui/OtpInput'
import { QrCode } from '@/ui/QrCode'
import { useToast } from '@/ui/Toast'

/** Muestra los 8 códigos de respaldo una sola vez, con copiar y descargar. */
export function CodigosRespaldo({ codigos, onListo, textoBoton = 'Continuar' }: { codigos: string[]; onListo: () => void; textoBoton?: string }) {
  const [guardados, setGuardados] = useState(false)
  const texto = `Códigos de respaldo de Grimorio (cada uno sirve una vez)\n\n${codigos.join('\n')}\n`
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-text-soft">
        Guárdalos en un lugar seguro. Cada código sirve <strong>una sola vez</strong> si pierdes tu autenticador. No los volveremos a mostrar.
      </p>
      <ol aria-label="Códigos de respaldo" className="m-0 grid list-none grid-cols-2 gap-2 rounded-control border border-line bg-surface-2 p-3 font-mono tabular-nums">
        {codigos.map((c) => (
          <li key={c} data-codigo-respaldo>
            {c}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void navigator.clipboard?.writeText(texto)}>Copiar</Button>
        <Button
          onClick={() => {
            const url = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }))
            const a = document.createElement('a')
            a.href = url
            a.download = 'grimorio-codigos-de-respaldo.txt'
            a.click()
            URL.revokeObjectURL(url)
          }}
        >
          Descargar
        </Button>
      </div>
      <CheckboxField label="Los guardé en un lugar seguro" checked={guardados} onChange={(e) => setGuardados(e.target.checked)} />
      <Button variant="primary" disabled={!guardados} onClick={onListo}>
        {textoBoton}
      </Button>
    </div>
  )
}

/** Inscribe un autenticador TOTP desde Ajustes (el primero activa el 2FA; también sirve para agregar otro). */
export function InscribirTotp({ onHecho, textoBoton = 'Activar 2FA' }: { onHecho: () => void; textoBoton?: string }) {
  const { auth } = useBackend()
  const [f, setF] = useState<TotpEnrollment | null>(null)
  const [codigo, setCodigo] = useState('')
  const { run, busy, error } = useAccion()
  useEffect(() => {
    void run(async () => setF(await auth.enrollTotp()))
  }, [auth, run])
  if (!f) return <FormError message={error} />
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault()
        const r = await run(() => auth.verifyTotpEnrollment(f.factorId, codigo))
        if (r.ok) onHecho()
      }}
    >
      <FormError message={error} />
      <ol className="m-0 flex flex-col gap-3 pl-5 text-text-soft">
        <li>Abre tu app autenticadora (Google Authenticator, Microsoft Authenticator, 1Password, Aegis…).</li>
        <li>Escanea este código QR o escribe la clave a mano.</li>
      </ol>
      <div className="flex flex-col items-center gap-3">
        <QrCode text={f.uri} label="Código QR para tu app autenticadora" />
        <p className="m-0 text-sm text-text-muted">Clave para escribir a mano:</p>
        <code data-totp-secret className="break-all rounded-control bg-surface-2 px-3 py-2 text-center font-mono tracking-wider">
          {f.secret}
        </code>
      </div>
      <OtpInput label="Código que muestra la app" value={codigo} onChange={setCodigo} />
      <Button type="submit" variant="primary" disabled={busy || codigo.length !== 6}>
        {textoBoton}
      </Button>
    </form>
  )
}

/** Paso del código TOTP (o de respaldo) tras la contraseña, o antes de cambiarla al recuperar. */
export function FormularioDesafio({ onHecho, permitirRespaldo = true }: { onHecho: () => void; permitirRespaldo?: boolean }) {
  const { auth } = useBackend()
  const { toast } = useToast()
  const [modo, setModo] = useState<'totp' | 'respaldo'>('totp')
  const [codigo, setCodigo] = useState('')
  const { run, busy, error } = useAccion()
  return modo === 'totp' ? (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault()
        const r = await run(() => auth.challengeTotp(codigo))
        if (r.ok) onHecho()
      }}
    >
      <FormError message={error} />
      <OtpInput label="Código de tu app autenticadora" value={codigo} onChange={setCodigo} autoFocus />
      <Button type="submit" variant="primary" disabled={busy || codigo.length !== 6}>
        Confirmar
      </Button>
      {permitirRespaldo ? (
        <button type="button" className="min-h-11 self-start font-semibold text-cielo-ink underline" onClick={() => setModo('respaldo')}>
          Usar un código de respaldo
        </button>
      ) : null}
    </form>
  ) : (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault()
        const r = await run(() => auth.redeemRecoveryCode(codigo))
        if (r.ok) {
          toast('Entraste con un código de respaldo. Tu 2FA quedó desactivado: actívalo de nuevo en Ajustes.')
          onHecho()
        }
      }}
    >
      <FormError message={error} />
      <p className="m-0 text-text-soft">Al usar un código de respaldo se desactiva tu 2FA. Podrás activarlo de nuevo en Ajustes con tu autenticador nuevo.</p>
      <TextField label="Código de respaldo" autoComplete="off" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="xxxxx-xxxxx" />
      <Button type="submit" variant="primary" disabled={busy || codigo.trim().length < 11}>
        Usar código
      </Button>
      <button type="button" className="min-h-11 self-start font-semibold text-cielo-ink underline" onClick={() => setModo('totp')}>
        Volver al autenticador
      </button>
    </form>
  )
}

export function Desafio2fa() {
  const sesion = useSession()
  const navigate = useNavigate()
  if (!sesion) return <Navigate to="/entrar" replace />
  if (!sesion.mfaPending || sesion.recovery) return <Navigate to={destinoSesion(sesion) ?? '/'} replace />
  return (
    <AuthLayout title="Código de verificación" subtitle="Abre tu app autenticadora y escribe el código de Grimorio.">
      <FormularioDesafio onHecho={() => navigate('/', { replace: true })} />
    </AuthLayout>
  )
}
