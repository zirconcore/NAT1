import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAccion, useBackend, usePerfil, useSession } from '@/app/backend-context'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { Card, PageHeader } from '@/ui/misc'
import { OtpInput } from '@/ui/OtpInput'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'
import { CodigosRespaldo, InscribirTotp } from './DosFactores'

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <Card>
      <h2 className="m-0 mb-4 font-display text-xl font-semibold">{titulo}</h2>
      {children}
    </Card>
  )
}

function Perfil() {
  const { db, storage } = useBackend()
  const perfil = usePerfil()
  const qc = useQueryClient()
  const { toast } = useToast()
  const [v, setV] = useState({ first_name: '', last_name: '', nickname: '' })
  const [cargadoDe, setCargadoDe] = useState<string | null>(null)
  const { run, busy, error } = useAccion()
  if (perfil.data && cargadoDe !== perfil.data.updated_at) {
    setCargadoDe(perfil.data.updated_at)
    setV({ first_name: perfil.data.first_name, last_name: perfil.data.last_name, nickname: perfil.data.nickname })
  }
  const id = perfil.data?.id ?? ''
  return (
    <Seccion titulo="Perfil">
      <div className="mb-4 flex items-center gap-4">
        <StoredImage bucket="avatars" path={perfil.data?.avatar_path} alt="Tu avatar" fallback={v.nickname || '?'} className="size-16 text-xl" />
        <ImagePicker
          label="Cambiar avatar"
          onPick={async (blob) => {
            const path = `${id}/avatar-${Date.now()}.webp`
            await storage.upload('avatars', path, blob)
            await db.update('profiles', { id }, { avatar_path: path })
            await qc.invalidateQueries({ queryKey: ['profiles'] })
            toast('Avatar actualizado.')
          }}
        />
      </div>
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => db.update('profiles', { id }, { first_name: v.first_name.trim(), last_name: v.last_name.trim(), nickname: v.nickname.trim() }))
          if (r.ok) {
            await qc.invalidateQueries({ queryKey: ['profiles'] })
            toast('Perfil guardado.')
          }
        }}
      >
        <div className="sm:col-span-3">
          <FormError message={error} />
        </div>
        <TextField label="Nombre" value={v.first_name} onChange={(e) => setV({ ...v, first_name: e.target.value })} />
        <TextField label="Apellido" value={v.last_name} onChange={(e) => setV({ ...v, last_name: e.target.value })} />
        <TextField label="Nick" value={v.nickname} onChange={(e) => setV({ ...v, nickname: e.target.value })} />
        <div className="sm:col-span-3">
          <Button type="submit" variant="primary" disabled={busy}>
            Guardar perfil
          </Button>
        </div>
      </form>
    </Seccion>
  )
}

function Correo() {
  const { auth } = useBackend()
  const sesion = useSession()
  const { toast } = useToast()
  const [nuevo, setNuevo] = useState('')
  const [clave, setClave] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [codigo, setCodigo] = useState('')
  const { run, busy, error } = useAccion()
  return (
    <Seccion titulo="Correo">
      <p className="m-0 mb-3 text-text-soft">
        Actual: <strong>{sesion?.user.email}</strong>
      </p>
      <FormError message={error} />
      {!enviado ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            const r = await run(() => auth.requestEmailChange(nuevo, clave))
            if (r.ok) {
              setEnviado(true)
              setClave('')
            }
          }}
        >
          <TextField className="min-w-64 flex-1" label="Correo nuevo" type="email" autoComplete="email" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          <TextField className="min-w-56 flex-1" label="Tu contraseña actual" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} />
          <Button type="submit" disabled={busy || !nuevo || !clave}>
            Enviar código
          </Button>
        </form>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            const r = await run(() => auth.verifyEmailChange(nuevo, codigo))
            if (r.ok) {
              toast('Correo actualizado.')
              setEnviado(false)
              setNuevo('')
              setCodigo('')
            }
          }}
        >
          <OtpInput label={`Código enviado a ${nuevo}`} value={codigo} onChange={setCodigo} />
          <Button type="submit" variant="primary" disabled={busy || codigo.length !== 6}>
            Confirmar correo
          </Button>
        </form>
      )}
    </Seccion>
  )
}

function Seguridad() {
  const { auth, db } = useBackend()
  const sesion = useSession()
  const activo = sesion?.hasTotp ?? false
  const qc = useQueryClient()
  const { toast } = useToast()
  const factores = useQuery({ queryKey: ['auth', 'factores', activo], enabled: activo, queryFn: () => auth.listFactors() })
  const quedan = useQuery({ queryKey: ['auth', 'respaldo', activo], enabled: activo, queryFn: () => db.rpc<number>('recovery_codes_left') })
  const [inscribir, setInscribir] = useState<'activar' | 'agregar' | null>(null)
  const [codigos, setCodigos] = useState<string[] | null>(null)
  const [codigoApagar, setCodigoApagar] = useState('')
  const { run, busy, error } = useAccion()
  return (
    <Seccion titulo="Verificación en dos pasos (2FA)">
      <FormError message={error} />
      {!activo ? (
        <>
          <p className="m-0 mb-3 text-text-soft">
            Es opcional. Si lo activas, cada vez que entres te pediremos, además de la contraseña, un código de tu app autenticadora.
          </p>
          <Button variant="primary" onClick={() => setInscribir('activar')}>
            Activar 2FA
          </Button>
        </>
      ) : (
        <>
          <p className="m-0 mb-4 text-text-soft">
            <strong className="text-jade-ink">Activo.</strong> Al entrar te pedimos el código de tu app autenticadora.
          </p>
          <h3 className="m-0 mb-2 text-base font-bold text-text-soft">Autenticadores</h3>
          <ul className="m-0 mb-3 flex list-none flex-col gap-2 p-0">
            {factores.data?.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-3">
                <span className="font-semibold">{f.name}</span>
                <span className="text-sm text-text-muted">desde {new Date(f.createdAt).toLocaleDateString('es-CO')}</span>
                {(factores.data?.length ?? 0) > 1 ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="ml-auto min-h-11 rounded-control px-3 font-semibold text-[#f49a96] disabled:text-text-muted"
                    onClick={async () => {
                      const r = await run(() => auth.removeFactor(f.id))
                      if (r.ok) await qc.invalidateQueries({ queryKey: ['auth'] })
                    }}
                  >
                    Quitar
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <Button onClick={() => setInscribir('agregar')}>Agregar otro autenticador</Button>
          <h3 className="m-0 mb-2 mt-5 text-base font-bold text-text-soft">Códigos de respaldo</h3>
          <p className="m-0 mb-3 text-text-muted">Te quedan {quedan.data ?? '…'} sin usar.</p>
          <Button
            disabled={busy}
            onClick={async () => {
              const r = await run(() => db.rpc<string[]>('generate_recovery_codes'))
              if (r.ok) setCodigos(r.value)
            }}
          >
            Generar códigos nuevos
          </Button>
          <h3 className="m-0 mb-2 mt-5 text-base font-bold text-text-soft">Desactivar el 2FA</h3>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              const r = await run(() => auth.disableTotp(codigoApagar))
              if (r.ok) {
                setCodigoApagar('')
                await qc.invalidateQueries({ queryKey: ['auth'] })
                toast('2FA desactivado.')
              }
            }}
          >
            <OtpInput label="Código actual de tu app" value={codigoApagar} onChange={setCodigoApagar} />
            <Button type="submit" disabled={busy || codigoApagar.length !== 6}>
              Desactivar 2FA
            </Button>
          </form>
        </>
      )}
      <Dialog open={inscribir !== null} onClose={() => setInscribir(null)} title={inscribir === 'agregar' ? 'Agregar autenticador' : 'Activar 2FA'}>
        {inscribir ? (
          <InscribirTotp
            textoBoton={inscribir === 'agregar' ? 'Agregar autenticador' : 'Activar 2FA'}
            onHecho={async () => {
              const primero = inscribir === 'activar'
              setInscribir(null)
              await qc.invalidateQueries({ queryKey: ['auth'] })
              if (!primero) return toast('Autenticador agregado.')
              const r = await run(() => db.rpc<string[]>('generate_recovery_codes'))
              if (r.ok) setCodigos(r.value)
              toast('2FA activado.')
            }}
          />
        ) : null}
      </Dialog>
      <Dialog open={codigos !== null} onClose={() => setCodigos(null)} title="Tus códigos de respaldo">
        {codigos ? (
          <CodigosRespaldo
            codigos={codigos}
            textoBoton="Listo"
            onListo={async () => {
              setCodigos(null)
              await qc.invalidateQueries({ queryKey: ['auth'] })
            }}
          />
        ) : null}
      </Dialog>
    </Seccion>
  )
}

function Contrasena() {
  const { auth } = useBackend()
  const { toast } = useToast()
  const [actual, setActual] = useState('')
  const [clave, setClave] = useState('')
  const [repetir, setRepetir] = useState('')
  const { run, busy, error, setError } = useAccion()
  return (
    <Seccion titulo="Contraseña">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault()
          if (clave.length < 10) return setError('Usa al menos 10 caracteres.')
          if (clave !== repetir) return setError('Las dos contraseñas no coinciden.')
          const r = await run(() => auth.updatePassword(clave, actual))
          if (r.ok) {
            toast('Contraseña cambiada. Cerramos tus otras sesiones.')
            setActual('')
            setClave('')
            setRepetir('')
          }
        }}
      >
        <div className="sm:col-span-4">
          <FormError message={error} />
        </div>
        <TextField label="Contraseña actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} />
        <TextField label="Contraseña nueva" type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
        <TextField label="Repítela" type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        <Button type="submit" disabled={busy || !actual}>
          Cambiar contraseña
        </Button>
      </form>
    </Seccion>
  )
}

function BorrarCuenta() {
  const { auth } = useBackend()
  const perfil = usePerfil()
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [confirmacion, setConfirmacion] = useState('')
  const [clave, setClave] = useState('')
  const { run, busy, error } = useAccion()
  const nick = perfil.data?.nickname ?? ''
  return (
    <Seccion titulo="Borrar cuenta">
      <p className="m-0 mb-3 text-text-soft">Se borran tus datos personales, tus personajes y las mesas que diriges. No se puede deshacer.</p>
      <button type="button" onClick={() => setAbierto(true)} className="min-h-11 rounded-control border border-[#f49a96] px-4 font-bold text-[#f49a96]">
        Borrar mi cuenta
      </button>
      <Dialog open={abierto} onClose={() => setAbierto(false)} title="¿Borrar tu cuenta?">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            const r = await run(() => auth.deleteAccount(clave))
            if (r.ok) navigate('/entrar', { replace: true })
          }}
        >
          <FormError message={error} />
          <TextField label={`Escribe tu nick (${nick}) para confirmar`} value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} />
          <TextField label="Tu contraseña" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} />
          <button type="submit" disabled={busy || confirmacion !== nick || !clave} className="min-h-11 rounded-control bg-[#f49a96] px-4 font-bold text-[#151315] disabled:opacity-50">
            Borrar para siempre
          </button>
        </form>
      </Dialog>
    </Seccion>
  )
}

export function Ajustes() {
  useEffect(() => {
    document.title = 'Ajustes · Grimorio'
  }, [])
  return (
    <>
      <PageHeader title="Ajustes de la cuenta" />
      <div className="flex flex-col gap-4">
        <Perfil />
        <Seguridad />
        <Correo />
        <Contrasena />
        <BorrarCuenta />
      </div>
    </>
  )
}
