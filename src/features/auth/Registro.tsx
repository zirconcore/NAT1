import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAccion, useBackend } from '@/app/backend-context'
import { AuthLayout } from '@/app/layouts'
import { Button } from '@/ui/Button'
import { CheckboxField, ErrorSummary, FormError, TextField } from '@/ui/form'
import { TextLink } from '@/ui/misc'
import { fuerzaClave, nickValido, validarRegistro } from './schemas'

function MedidorClave({ clave }: { clave: string }) {
  const f = fuerzaClave(clave)
  const colores = ['#f49a96', '#f49a96', '#f0cb7e', '#86dcc0', '#86dcc0']
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i < f.nivel ? colores[f.nivel] : '#2a252a' }} />
        ))}
      </div>
      <p className="m-0 mt-1 text-sm text-text-muted">Seguridad: {clave ? f.texto : '—'}</p>
    </div>
  )
}

export function Registro() {
  const { auth, db } = useBackend()
  const navigate = useNavigate()
  const [v, setV] = useState({ firstName: '', lastName: '', nickname: '', email: '', password: '', privacidad: false })
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [chequeo, setChequeo] = useState<{ nick: string; libre: boolean } | null>(null)
  const nickLibre = chequeo && chequeo.nick === v.nickname.trim() ? chequeo.libre : null
  const { run, busy, error } = useAccion()
  const set = (k: keyof typeof v) => (e: { target: { value: string; checked?: boolean; type?: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? Boolean(e.target.checked) : e.target.value }))

  useEffect(() => {
    const nick = v.nickname.trim()
    if (!nickValido(nick)) return
    const t = window.setTimeout(async () => {
      try {
        setChequeo({ nick, libre: await db.rpc<boolean>('nick_available', { p_nick: nick }) })
      } catch {
        setChequeo(null)
      }
    }, 400)
    return () => window.clearTimeout(t)
  }, [v.nickname, db])

  const nickHint =
    nickLibre === true ? <span className="text-[#86dcc0]">Disponible</span> : nickLibre === false ? <span className="text-[#f49a96]">Ya está en uso</span> : 'Es tu nombre visible en las mesas.'

  return (
    <AuthLayout title="Crear cuenta" subtitle="Te enviaremos un código a tu correo para verificarlo. El 2FA lo puedes activar después, en Ajustes.">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const errs = validarRegistro(v)
          if (Object.keys(errs).length > 0) return setErrores(errs)
          if (nickLibre === false) return setErrores({ nickname: 'Ese nick ya está en uso' })
          setErrores({})
          const r2 = await run(() =>
            auth.signUp({
              email: v.email.trim(),
              password: v.password,
              firstName: v.firstName.trim(),
              lastName: v.lastName.trim(),
              nickname: v.nickname.trim(),
              acceptPrivacy: true,
            }),
          )
          if (!r2.ok) return
          navigate(`/verificar-correo?email=${encodeURIComponent(v.email.trim())}`)
        }}
      >
        <ErrorSummary errors={Object.values(errores)} />
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nombre" autoComplete="given-name" value={v.firstName} onChange={set('firstName')} error={errores.firstName} />
          <TextField label="Apellido" autoComplete="family-name" value={v.lastName} onChange={set('lastName')} error={errores.lastName} />
        </div>
        <TextField label="Nick" autoComplete="username" value={v.nickname} onChange={set('nickname')} error={errores.nickname} hint={nickHint} />
        <TextField label="Correo" type="email" autoComplete="email" value={v.email} onChange={set('email')} error={errores.email} />
        <div>
          <TextField label="Contraseña" type="password" autoComplete="new-password" value={v.password} onChange={set('password')} error={errores.password} hint="Mínimo 10 caracteres." />
          <MedidorClave clave={v.password} />
        </div>
        <CheckboxField
          label={
            <>
              Acepto la <TextLink to="/privacidad">política de tratamiento de datos</TextLink>
            </>
          }
          checked={v.privacidad}
          onChange={set('privacidad')}
          error={errores.privacidad}
        />
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Creando cuenta…' : 'Crear cuenta'}
        </Button>
      </form>
      <p className="m-0 mt-5 text-sm text-text-muted">
        ¿Ya tienes cuenta? <TextLink to="/entrar">Entrar</TextLink>
      </p>
    </AuthLayout>
  )
}
