import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAccion, useBackend } from '@/app/backend-context'
import { AuthLayout } from '@/app/layouts'
import { AuthError } from '@/data/db'
import { Button } from '@/ui/Button'
import { FormError, TextField } from '@/ui/form'
import { TextLink } from '@/ui/misc'

export function Entrar() {
  const { auth } = useBackend()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { run, busy, error, setError } = useAccion()
  return (
    <AuthLayout title="Entrar" subtitle="Con tu correo y contraseña. Si activaste el 2FA, después te pedimos el código del autenticador.">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (!email || !password) return setError('Escribe tu correo y tu contraseña.')
          try {
            await auth.signIn(email, password)
            navigate(from && from !== '/entrar' ? from : '/', { replace: true })
          } catch (err) {
            if (err instanceof AuthError && err.code === 'EMAIL_NOT_CONFIRMED') {
              await auth.resendEmail(email)
              navigate(`/verificar-correo?email=${encodeURIComponent(email)}`)
              return
            }
            await run(() => Promise.reject(err as Error))
          }
        }}
        className="flex flex-col gap-4"
      >
        <FormError message={error} />
        <TextField label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextField label="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
      <div className="mt-5 flex flex-col gap-2 text-sm">
        <TextLink to="/recuperar">¿Olvidaste tu contraseña?</TextLink>
        <p className="m-0 text-text-muted">
          ¿No tienes cuenta? <TextLink to="/registro">Crear cuenta</TextLink>
        </p>
      </div>
    </AuthLayout>
  )
}
