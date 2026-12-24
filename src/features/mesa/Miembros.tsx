import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import { codigoVisible } from '@/data/api'
import { Button } from '@/ui/Button'
import { ConfirmDialog, Dialog } from '@/ui/Dialog'
import { FormError, SelectField, TextField } from '@/ui/form'
import { Badge, Card, PageHeader } from '@/ui/misc'
import { StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import { useMesa, type MiembroConPerfil } from './contexto'

type Pendiente = { id: string; nickname: string; created_at: string }

export function Miembros() {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const [destino, setDestino] = useState('')
  const [expulsar, setExpulsar] = useState<MiembroConPerfil | null>(null)
  const [regenerar, setRegenerar] = useState(false)
  const [ceder, setCeder] = useState(false)
  const invitar = useAccion()
  const acciones = useAccion()
  const pendientes = useQuery({
    queryKey: ['invitations', ctx.mesa.id],
    queryFn: () => db.rpc<Pendiente[]>('mesa_invitations', { p_mesa: ctx.mesa.id }),
  })
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => ['mesas', 'mesa_members', 'invitations'].includes(String(q.queryKey[0])) })
  const color = sectionColors.conocidos
  return (
    <>
      <PageHeader title="Miembros" color={color} subtitle="Comparte el código o invita por nick o correo." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="m-0 mb-2 font-display text-lg font-semibold">Código de la mesa</h2>
          <p className="m-0 font-display text-4xl font-bold tracking-widest text-brasa-ink tabular" data-codigo-mesa>
            {codigoVisible(ctx.mesa.code)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              onClick={async () => {
                await navigator.clipboard?.writeText(codigoVisible(ctx.mesa.code))
                toast('Código copiado.')
              }}
            >
              Copiar código
            </Button>
            <Button onClick={() => setRegenerar(true)}>Generar otro</Button>
          </div>
        </Card>
        <Card>
          <h2 className="m-0 mb-3 font-display text-lg font-semibold">Invitar</h2>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              const r = await invitar.run(() => db.rpc('invite_player', { p_mesa: ctx.mesa.id, p_target: destino }))
              if (r.ok) {
                toast('Invitación enviada.')
                setDestino('')
                await refrescar()
              }
            }}
          >
            <div className="w-full">
              <FormError message={invitar.error} />
            </div>
            <TextField className="min-w-56 flex-1" label="Nick o correo" value={destino} onChange={(e) => setDestino(e.target.value)} autoComplete="off" />
            <Button type="submit" variant="primary" color={color} disabled={invitar.busy || !destino.trim()}>
              Invitar
            </Button>
          </form>
          {pendientes.data && pendientes.data.length > 0 ? (
            <>
              <h3 className="m-0 mb-2 mt-4 text-base font-bold text-text-soft">Pendientes</h3>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {pendientes.data.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-control border border-line p-2.5">
                    <span className="min-w-0 font-semibold wrap-anywhere">{p.nickname}</span>
                    <button
                      type="button"
                      className="ml-auto min-h-11 rounded-control px-3 text-sm font-semibold text-[#f49a96] hover:bg-surface-2"
                      onClick={async () => {
                        const r = await acciones.run(() => db.rpc('revoke_invitation', { p_invitation: p.id }))
                        if (r.ok) await refrescar()
                      }}
                    >
                      Revocar
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Card>
      </div>
      <h2 className="m-0 mb-3 mt-6 font-display text-xl font-semibold">En la mesa ({ctx.miembros.length})</h2>
      <FormError message={acciones.error} />
      <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2" aria-label="Miembros de la mesa">
        {ctx.miembros.map((m) => (
          <li key={m.user_id} className="flex min-w-0 items-center gap-3 rounded-card border border-line bg-surface-1 p-3">
            <StoredImage bucket="avatars" path={m.perfil?.avatar_path} alt="" fallback={m.perfil?.nickname ?? '?'} className="size-10" />
            <div className="min-w-0">
              <p className="m-0 font-semibold wrap-anywhere">{m.perfil?.nickname}</p>
              <p className="m-0 text-sm text-text-muted">
                {m.perfil?.first_name} {m.perfil?.last_name}
              </p>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Badge color={m.role === 'master' ? '#f6a983' : '#86dcc0'}>
                {m.user_id === ctx.mesa.master_id ? 'Máster principal' : m.role === 'master' ? 'Máster' : 'Jugador'}
              </Badge>
              {ctx.esDueno && m.user_id !== ctx.userId ? (
                <button
                  type="button"
                  disabled={acciones.busy}
                  className="min-h-11 rounded-control px-2 text-sm font-semibold text-brasa-ink hover:bg-surface-2"
                  onClick={async () => {
                    const r = await acciones.run(() => db.rpc('set_member_master', { p_mesa: ctx.mesa.id, p_user: m.user_id, p_master: m.role !== 'master' }))
                    if (r.ok) {
                      toast(m.role === 'master' ? `${m.perfil?.nickname ?? ''} ya no es máster.` : `${m.perfil?.nickname ?? ''} ahora es máster.`)
                      await refrescar()
                    }
                  }}
                >
                  {m.role === 'master' ? 'Quitar como máster' : 'Hacer máster'}
                  <span className="sr-only"> a {m.perfil?.nickname}</span>
                </button>
              ) : null}
              {m.user_id !== ctx.userId && m.user_id !== ctx.mesa.master_id && (m.role === 'player' || ctx.esDueno) ? (
                <button
                  type="button"
                  className="min-h-11 rounded-control px-2 text-sm font-semibold text-[#f49a96] hover:bg-surface-2"
                  onClick={() => setExpulsar(m)}
                >
                  Expulsar<span className="sr-only"> a {m.perfil?.nickname}</span>
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {ctx.esDueno && ctx.miembros.length > 1 ? (
        <div className="mt-4">
          <Button onClick={() => setCeder(true)}>Ceder mi rol de máster principal</Button>
        </div>
      ) : null}
      {ceder ? <CederMesa cerrar={() => setCeder(false)} alTerminar={refrescar} /> : null}
      <ConfirmDialog
        open={expulsar !== null}
        onClose={() => setExpulsar(null)}
        title={`¿Expulsar a ${expulsar?.perfil?.nickname ?? ''}?`}
        body="Dejará de ver la mesa. Su personaje se archiva y lo puedes seguir consultando."
        confirmLabel="Expulsar"
        busy={acciones.busy}
        onConfirm={async () => {
          if (!expulsar) return
          const r = await acciones.run(() => db.rpc('remove_member', { p_mesa: ctx.mesa.id, p_user: expulsar.user_id }))
          setExpulsar(null)
          if (r.ok) await refrescar()
        }}
      />
      <ConfirmDialog
        open={regenerar}
        onClose={() => setRegenerar(false)}
        title="¿Generar un código nuevo?"
        body="El código actual dejará de funcionar. Quienes ya están en la mesa no se ven afectados."
        confirmLabel="Generar código"
        busy={acciones.busy}
        onConfirm={async () => {
          const r = await acciones.run(() => db.rpc('regenerate_code', { p_mesa: ctx.mesa.id }))
          setRegenerar(false)
          if (r.ok) await refrescar()
        }}
      />
    </>
  )
}

/** El máster principal pasa la mesa a otro miembro y queda como co-máster (decisión 3). */
function CederMesa({ cerrar, alTerminar }: { cerrar: () => void; alTerminar: () => Promise<void> }) {
  const ctx = useMesa()
  const db = useDb()
  const { toast } = useToast()
  const accion = useAccion()
  const candidatos = ctx.miembros.filter((m) => m.user_id !== ctx.userId)
  const [destino, setDestino] = useState(candidatos[0]?.user_id ?? '')
  const [confirmar, setConfirmar] = useState('')
  return (
    <Dialog open onClose={cerrar} title="Ceder el rol de máster principal">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await accion.run(() => db.rpc('transfer_mesa', { p_mesa: ctx.mesa.id, p_user: destino, p_confirm: confirmar }))
          if (r.ok) {
            toast('Cediste la mesa. Sigues como máster.')
            await alTerminar()
            cerrar()
          }
        }}
      >
        <p className="m-0 text-text-soft">
          La otra persona pasa a ser el máster principal: nombra y quita másteres, y puede volver a ceder la mesa. Tú sigues como máster.
        </p>
        <FormError message={accion.error} />
        <SelectField label="¿A quién?" value={destino} onChange={(e) => setDestino(e.target.value)} options={candidatos.map((m) => ({ value: m.user_id, label: m.perfil?.nickname ?? 'Sin nick' }))} />
        <TextField label={`Escribe «${ctx.mesa.name}» para confirmar`} value={confirmar} onChange={(e) => setConfirmar(e.target.value)} autoComplete="off" />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={accion.busy || !destino || confirmar.trim().toLowerCase() !== ctx.mesa.name.trim().toLowerCase()}>
            Ceder la mesa
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
