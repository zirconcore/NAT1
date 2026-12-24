import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { destinoSesion, useAccion, useBackend, useSession } from '@/app/backend-context'
import { AuthLayout } from '@/app/layouts'
import { Button } from '@/ui/Button'
import { FormError, TextField } from '@/ui/form'
import { OtpInput } from '@/ui/OtpInput'
import { TextLink } from '@/ui/misc'

/** Botón "reenviar" con espera de 60 s. */
function Reenviar({ onClick }: { onClick: () => Promise<void> }) {
  const [espera, setEspera] = useState(60)
  useEffect(() => {
    if (espera <= 0) return
    const t = window.setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [espera])
  return (
    <button
      type="button"
      disabled={espera > 0}
      onClick={async () => {
        await onClick()
        setEspera(60)
      }}
      className="min-h-11 font-semibold text-cielo-ink underline disabled:text-text-muted disabled:no-underline"
    >
      {espera > 0 ? `Reenviar código en ${espera} s` : 'Reenviar código'}
    </button>
  )
}

export function VerificarCorreo() {
  const { auth } = useBackend()
  const sesion = useSession()
  const [params] = useSearchParams()
  const email = params.get('email') ?? sesion?.user.email ?? ''
  const [codigo, setCodigo] = useState('')
  const navigate = useNavigate()
  const { run, busy, error } = useAccion()
  if (sesion) return <Navigate to={destinoSesion(sesion) ?? '/'} replace />
  if (!email) return <Navigate to="/entrar" replace />
  return (
    <AuthLayout title="Verifica tu correo" subtitle={<>Te enviamos un código de 6 dígitos a <strong className="text-text-soft">{email}</strong>.</>}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => auth.verifyEmail(email, codigo))
          if (r.ok) navigate('/', { replace: true })
        }}
      >
        <FormError message={error} />
        <OtpInput value={codigo} onChange={setCodigo} autoFocus />
        <Button type="submit" variant="primary" disabled={busy || codigo.length !== 6}>
          Verificar correo
        </Button>
      </form>
      <div className="mt-3">
        <Reenviar onClick={() => auth.resendEmail(email)} />
      </div>
    </AuthLayout>
  )
}

export function Recuperar() {
  const { auth } = useBackend()
  const [email, setEmail] = useState('')
  const [listo, setListo] = useState(false)
  const { run, busy, error } = useAccion()
  return (
    <AuthLayout title="Recupera tu cuenta" subtitle="Te enviamos un enlace a tu correo. Solo sirve para tu propia cuenta.">
      {listo ? (
        <p role="status" className="m-0 rounded-control border border-[#86dcc0]/50 bg-[#86dcc0]/10 p-3 text-text-soft">
          Si existe una cuenta con ese correo, te enviamos un enlace. Vence en 1 hora.
        </p>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            const r = await run(() => auth.requestPasswordReset(email))
            if (r.ok) setListo(true)
          }}
        >
          <FormError message={error} />
          <TextField label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="primary" disabled={busy || !email}>
            Enviar enlace
          </Button>
        </form>
      )}
      <p className="m-0 mt-5 text-sm">
        <TextLink to="/entrar">Volver a entrar</TextLink>
      </p>
    </AuthLayout>
  )
}
