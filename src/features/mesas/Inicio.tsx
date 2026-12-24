import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAccion, useDb, useSession } from '@/app/backend-context'
import { codigoVisible, type Mesa, type Miembro } from '@/data/api'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { Icon } from '@/ui/Icon'
import { Badge, Card, EmptyState, ErrorBox, Loading, PageHeader } from '@/ui/misc'
import { useToast } from '@/ui/Toast'
import { mensajeDeError } from '@/lib/errors'

type Invitacion = { id: string; mesa_id: string; mesa_name: string; by: string; created_at: string }

function Invitaciones() {
  const db = useDb()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { toast } = useToast()
  const q = useQuery({ queryKey: ['invitations', 'mias'], meta: { tables: ['invitations', 'events'] }, queryFn: () => db.rpc<Invitacion[]>('my_invitations') })
  const { run, busy, error } = useAccion()
  if (!q.data || q.data.length === 0) return null
  return (
    <section aria-labelledby="invitaciones" className="mb-6">
      <h2 id="invitaciones" className="m-0 mb-3 font-display text-xl font-semibold text-cielo-ink">
        Invitaciones
      </h2>
      <FormError message={error} />
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {q.data.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-card border border-cielo-ink/40 bg-cielo/5 p-4">
            <div className="min-w-0">
              <p className="m-0 font-display text-lg font-semibold">{i.mesa_name}</p>
              <p className="m-0 text-sm text-text-muted">Te invitó {i.by}</p>
            </div>
            <div className="ml-auto flex gap-2">
              <Button
                disabled={busy}
                onClick={async () => {
                  const r = await run(() => db.rpc('respond_invitation', { p_invitation: i.id, p_accept: false }))
                  if (r.ok) await qc.invalidateQueries({ queryKey: ['invitations'] })
                }}
              >
                Rechazar
              </Button>
              <Button
                variant="primary"
                color="#98c9f6"
                disabled={busy}
                onClick={async () => {
                  const r = await run(() => db.rpc<string>('respond_invitation', { p_invitation: i.id, p_accept: true }))
                  if (r.ok) {
                    await qc.invalidateQueries()
                    toast(`Entraste a ${i.mesa_name}.`)
                    navigate(`/mesa/${r.value}`)
                  }
                }}
              >
                Aceptar
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CrearMesa({ abierto, onClose }: { abierto: boolean; onClose: () => void }) {
  const db = useDb()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [nombre, setNombre] = useState('')
  const { run, busy, error } = useAccion()
  return (
    <Dialog open={abierto} onClose={onClose} title="Crear mesa">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => db.rpc<{ id: string; code: string }>('create_mesa', { p_name: nombre }))
          if (r.ok) {
            await qc.invalidateQueries({ queryKey: ['mesas'] })
            navigate(`/mesa/${r.value.id}/configurar`)
          }
        }}
      >
        <FormError message={error} />
        <TextField label="Nombre de la mesa" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} autoFocus hint="Quedarás como máster. Después eliges las reglas." />
        <Button type="submit" variant="primary" disabled={busy || !nombre.trim()}>
          Crear mesa
        </Button>
      </form>
    </Dialog>
  )
}

function Unirse() {
  const db = useDb()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [codigo, setCodigo] = useState('')
  const { run, busy, error } = useAccion()
  return (
    <Card>
      <h2 className="m-0 mb-3 font-display text-lg font-semibold">Unirse con un código</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => db.rpc<string>('join_mesa_by_code', { p_code: codigo }))
          if (r.ok) {
            await qc.invalidateQueries({ queryKey: ['mesas'] })
            navigate(`/mesa/${r.value}`)
          }
        }}
      >
        <div className="w-full">
          <FormError message={error} />
        </div>
        <TextField
          className="min-w-48 flex-1"
          label="Código de la mesa"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())}
          placeholder="K7Q-XM2"
          autoComplete="off"
          maxLength={8}
        />
        <Button type="submit" disabled={busy || codigo.replace(/[^A-Z0-9]/g, '').length !== 6}>
          Unirse
        </Button>
      </form>
    </Card>
  )
}

export function Inicio() {
  const db = useDb()
  const sesion = useSession()
  const [crear, setCrear] = useState(false)
  useEffect(() => {
    document.title = 'Tus mesas · Grimorio'
  }, [])
  const mesas = useQuery({
    queryKey: ['mesas', 'mias'],
    meta: { tables: ['mesas', 'mesa_members'] },
    queryFn: async () => {
      const [lista, miembros] = await Promise.all([
        db.select<Mesa>('mesas', { order: [['created_at', 'desc']] }),
        db.select<Miembro>('mesa_members', { eq: { user_id: sesion?.user.id } }),
      ])
      const rol = new Map(miembros.map((m) => [m.mesa_id, m.role]))
      return lista.map((m) => ({ ...m, rol: rol.get(m.id) ?? 'player' }))
    },
  })
  return (
    <>
      <PageHeader
        title="Tus mesas"
        subtitle="Crea una mesa para dirigir o únete a una con su código."
        actions={
          <Button variant="primary" onClick={() => setCrear(true)}>
            Crear mesa
          </Button>
        }
      />
      <Invitaciones />
      {mesas.isPending ? <Loading /> : null}
      {mesas.error ? <ErrorBox message={mensajeDeError(mesas.error)} onRetry={() => void mesas.refetch()} /> : null}
      {mesas.data && mesas.data.length === 0 ? (
        <EmptyState title="Todavía no tienes mesas" body="Crea la tuya o pide el código a tu máster." />
      ) : null}
      {mesas.data && mesas.data.length > 0 ? (
        <ul className="m-0 mb-6 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3" aria-label="Mesas">
          {mesas.data.map((m) => (
            <li key={m.id}>
              <Link
                to={`/mesa/${m.id}`}
                className="flex h-full flex-col gap-2 rounded-card border border-line bg-surface-1 p-4 no-underline hover:border-brasa/60 hover:bg-surface-2"
              >
                <span className="flex items-center gap-2">
                  <Icon name="mesas" color="#f6a983" />
                  <span className="font-display text-lg font-semibold text-text">{m.name}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <Badge color={m.rol === 'master' ? '#f6a983' : '#86dcc0'}>{m.rol === 'master' ? 'Máster' : 'Jugador'}</Badge>
                  {!m.setup_completed_at ? <Badge color="#f0cb7e">Sin configurar</Badge> : null}
                  {m.rol === 'master' ? <Badge>Código {codigoVisible(m.code)}</Badge> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Unirse />
      <CrearMesa abierto={crear} onClose={() => setCrear(false)} />
    </>
  )
}
