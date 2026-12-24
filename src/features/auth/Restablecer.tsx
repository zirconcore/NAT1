import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAccion, useBackend, useSession } from '@/app/backend-context'
import { AuthLayout } from '@/app/layouts'
import { Button } from '@/ui/Button'
import { ErrorSummary, FormError, TextField } from '@/ui/form'
import { Loading, TextLink } from '@/ui/misc'
import { useToast } from '@/ui/Toast'
import { FormularioDesafio } from './DosFactores'

export function Restablecer() {
  const { auth } = useBackend()
  const sesion = useSession()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [estado, setEstado] = useState<'cargando' | 'invalido' | 'listo'>(sesion?.recovery ? 'listo' : 'cargando')
  const [clave, setClave] = useState('')
  const [repetir, setRepetir] = useState('')
  const [errores, setErrores] = useState<string[]>([])
  const { run, busy, error } = useAccion()

  useEffect(() => {
    if (estado !== 'cargando') return
    void auth.startRecovery(window.location.href).then((ok) => {
      if (ok) window.history.replaceState(null, '', '/restablecer')
      setEstado(ok ? 'listo' : 'invalido')
    })
  }, [auth, estado])

  if (estado === 'cargando') return <Loading />
  if (estado === 'invalido' || !sesion?.recovery)
    return (
      <AuthLayout title="Enlace no válido" subtitle="El enlace venció o ya se usó.">
        <TextLink to="/recuperar">Pedir un enlace nuevo</TextLink>
      </AuthLayout>
    )
  if (sesion.mfaPending)
    return (
      <AuthLayout title="Confirma que eres tú" subtitle="Antes de cambiar la contraseña, escribe el código de tu autenticador.">
        <FormularioDesafio onHecho={() => {}} />
      </AuthLayout>
    )
  return (
    <AuthLayout title="Contraseña nueva" subtitle="Al guardarla se cerrarán tus otras sesiones.">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const lista: string[] = []
          if (clave.length < 10) lista.push('Usa al menos 10 caracteres.')
          if (clave !== repetir) lista.push('Las dos contraseñas no coinciden.')
          setErrores(lista)
          if (lista.length > 0) return
          const r = await run(() => auth.updatePassword(clave))
          if (r.ok) {
            toast('Tu contraseña cambió.')
            navigate('/', { replace: true })
          }
        }}
      >
        <ErrorSummary errors={errores} />
        <FormError message={error} />
        <TextField label="Contraseña nueva" type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
        <TextField label="Repite la contraseña" type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        <Button type="submit" variant="primary" disabled={busy}>
          Guardar contraseña
        </Button>
      </form>
    </AuthLayout>
  )
}
