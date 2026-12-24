import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useBackend, useDb } from '@/app/backend-context'
import type { Grupo, MiembroDeGrupo, MiembroGrupo, Npc } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { Combobox, MultiCombobox } from '@/ui/Combobox'
import { ConfirmDialog, Dialog } from '@/ui/Dialog'
import { CheckboxField, FormError, SelectField, TextArea, TextField } from '@/ui/form'
import { Badge, EmptyState, Loading, PageHeader, SoloLectura } from '@/ui/misc'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'

const COLOR = '#c9b2f5'
const ROL: Record<MiembroDeGrupo['role'], string> = { lider: 'Líder', colider: 'Colíder', integrante: 'Integrante' }

function useGrupos() {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['groups', mesa.id],
    meta: { tables: ['groups', 'group_members', 'characters'] },
    queryFn: async () => {
      const [grupos, miembros, pjs] = await Promise.all([
        db.select<Grupo>('groups', { eq: { mesa_id: mesa.id }, order: [['name', 'asc']] }),
        db.select<MiembroDeGrupo & { mesa_id: string }>('group_members', { eq: { mesa_id: mesa.id }, order: [['joined_at', 'asc']] }),
        db.rpc<MiembroGrupo[]>('party', { p_mesa: mesa.id }),
      ])
      return { grupos, miembros, pjs }
    },
  })
}

function useNpcs(activo: boolean) {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({ queryKey: ['npcs', mesa.id, 'grupos'], enabled: activo, queryFn: () => db.select<Npc>('npcs', { eq: { mesa_id: mesa.id }, order: [['name', 'asc']] }) })
}

/** Grupos (objetivo 28): de jugadores, mixtos o solo de NPC, con líder, colíderes e integrantes. */
export function Grupos() {
  const ctx = useMesa()
  const q = useGrupos()
  const [crear, setCrear] = useState(false)
  const [abierto, setAbierto] = useState<string | null>(null)
  const esMaster = ctx.rol === 'master'
  const yo = ctx.miPersonaje
  const datos = q.data
  const npcs = useNpcs(esMaster)
  const nombre = (m: MiembroDeGrupo) => (m.character_id ? (datos?.pjs.find((p) => p.id === m.character_id)?.name ?? 'Personaje') : (npcs.data?.find((n) => n.id === m.npc_id)?.name ?? 'NPC'))
  const invitaciones = (datos?.miembros ?? []).filter((m) => m.status === 'invitado' && m.character_id === yo?.id)
  return (
    <SoloLectura activo={ctx.cerrada}>
      <PageHeader
        title="Grupos"
        color={COLOR}
        subtitle="Equipos de la mesa. El líder invita y cada uno acepta; por los NPC decide el máster."
        actions={esMaster || yo?.status === 'approved' ? <Button variant="primary" color={COLOR} onClick={() => setCrear(true)}>Crear grupo</Button> : undefined}
      />
      {q.isPending ? <Loading /> : null}
      {invitaciones.length > 0 ? <Invitaciones invitaciones={invitaciones} grupos={datos?.grupos ?? []} /> : null}
      {datos && datos.grupos.length === 0 ? <EmptyState title="Sin grupos todavía" body="Crea el primero y suma a tus compañeros." /> : null}
      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2 2xl:grid-cols-3" aria-label="Grupos">
        {datos?.grupos.map((g) => {
          const miembros = datos.miembros.filter((m) => m.group_id === g.id && m.status === 'activo')
          const lider = miembros.find((m) => m.role === 'lider')
          const tipo = miembros.every((m) => m.npc_id) ? 'Solo NPC' : miembros.some((m) => m.npc_id) ? 'Mixto' : 'De jugadores'
          return (
            <li key={g.id}>
              <button type="button" onClick={() => setAbierto(g.id)} className="flex h-full w-full items-center gap-3 rounded-card border border-line bg-surface-1 p-4 text-left hover:bg-surface-2" style={{ borderLeft: `3px solid ${COLOR}` }}>
                <StoredImage bucket="mesa-assets" path={g.icon_path} alt="" fallback={g.name} shape="hex" className="size-14 text-lg" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-display text-lg font-semibold">{g.name}</span>
                  <span className="text-sm text-text-muted">
                    {miembros.length} integrante(s) · {esMaster ? tipo : `${miembros.filter((m) => m.character_id).length} personaje(s)`}
                    {lider ? ` · Líder: ${nombre(lider)}` : ''}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {crear ? <CrearGrupo cerrar={() => setCrear(false)} /> : null}
      {abierto && datos ? <DetalleGrupo grupo={datos.grupos.find((g) => g.id === abierto) ?? null} miembros={datos.miembros.filter((m) => m.group_id === abierto)} pjs={datos.pjs} npcs={npcs.data ?? []} cerrar={() => setAbierto(null)} /> : null}
    </SoloLectura>
  )
}

function Invitaciones({ invitaciones, grupos }: { invitaciones: MiembroDeGrupo[]; grupos: Grupo[] }) {
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  return (
    <section aria-label="Invitaciones" className="mb-4 rounded-card border border-[#c9b2f5]/60 bg-[#c9b2f5]/10 p-4">
      <FormError message={accion.error} />
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {invitaciones.map((m) => {
          const g = grupos.find((x) => x.id === m.group_id)
          const responder = async (aceptar: boolean) => {
            if ((await accion.run(() => db.rpc('respond_group_invite', { p_member: m.id, p_accept: aceptar }))).ok) await qc.invalidateQueries()
          }
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Te invitaron a {g?.name ?? 'un grupo'}</span>
              <span className="ml-auto flex gap-2">
                <Button variant="primary" color={COLOR} disabled={accion.busy} onClick={() => void responder(true)}>
                  Aceptar<span className="sr-only"> la invitación a {g?.name}</span>
                </Button>
                <Button disabled={accion.busy} onClick={() => void responder(false)}>
                  Rechazar<span className="sr-only"> la invitación a {g?.name}</span>
                </Button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function CrearGrupo({ cerrar }: { cerrar: () => void }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const esMaster = ctx.rol === 'master'
  const npcs = useNpcs(esMaster)
  const [nombre, setNombre] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [elegidos, setElegidos] = useState<string[]>([])
  return (
    <Dialog open onClose={cerrar} title="Crear grupo">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await accion.run(() =>
            db.rpc('create_group', { p_mesa: ctx.mesa.id, p_name: nombre, p_description: descripcion, p_character: esMaster ? null : (ctx.miPersonaje?.id ?? null), p_npcs: esMaster ? elegidos : [] }),
          )
          if (r.ok) {
            await qc.invalidateQueries()
            toast('Grupo creado.')
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        <TextField label="Nombre del grupo" required maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <TextArea label="Descripción" rows={3} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        {esMaster ? (
          <MultiCombobox label="NPC del grupo" options={(npcs.data ?? []).map((n) => ({ value: n.id, label: n.name }))} values={elegidos} onChange={setElegidos} />
        ) : (
          <p className="m-0 text-sm text-text-muted">Quedas como líder con {ctx.miPersonaje?.name}. Después invitas a los demás.</p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || !nombre.trim()}>
            Crear
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function DetalleGrupo({ grupo, miembros, pjs, npcs, cerrar }: { grupo: Grupo | null; miembros: MiembroDeGrupo[]; pjs: MiembroGrupo[]; npcs: Npc[]; cerrar: () => void }) {
  const ctx = useMesa()
  const db = useDb()
  const { storage } = useBackend()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const esMaster = ctx.rol === 'master'
  const yo = miembros.find((m) => m.character_id && m.character_id === ctx.miPersonaje?.id && m.status === 'activo')
  const manda = esMaster || yo?.role === 'lider'
  const [nombre, setNombre] = useState(grupo?.name ?? '')
  const [descripcion, setDescripcion] = useState(grupo?.description ?? '')
  const [icono, setIcono] = useState(grupo?.icon_path ?? null)
  const [invitar, setInvitar] = useState<string | null>(null)
  const [npc, setNpc] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<string[]>([])
  const [borrar, setBorrar] = useState(false)
  const conocidos = useQuery({
    queryKey: ['known_npcs', ctx.miPersonaje?.id],
    enabled: !esMaster && yo?.role === 'lider',
    queryFn: () => db.rpc<{ id: string; name: string }[]>('known_npcs', { p_character: ctx.miPersonaje?.id }),
  })
  if (!grupo) return null
  const nombreDe = (m: MiembroDeGrupo) => (m.character_id ? (pjs.find((p) => p.id === m.character_id)?.name ?? 'Personaje') : (npcs.find((n) => n.id === m.npc_id)?.name ?? 'NPC'))
  const refrescar = () => qc.invalidateQueries()
  const hacer = async (fn: string, args: Record<string, unknown>, ok?: string) => {
    const r = await accion.run(() => db.rpc(fn, args))
    if (r.ok) {
      await refrescar()
      if (ok) toast(ok)
    }
    return r.ok
  }
  const activos = miembros.filter((m) => m.status === 'activo')
  const pendientes = miembros.filter((m) => m.status !== 'activo')
  const fuera = pjs.filter((p) => p.status === 'approved' && !miembros.some((m) => m.character_id === p.id))
  const opcionesNpc = esMaster ? npcs.filter((n) => !miembros.some((m) => m.npc_id === n.id)) : (conocidos.data ?? []).filter((n) => !miembros.some((m) => m.npc_id === n.id))
  return (
    <Dialog open onClose={cerrar} title={grupo.name} wide>
      <div className="flex flex-col gap-4">
        <FormError message={accion.error} />
        {manda ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void hacer('update_group', { p_group: grupo.id, p_name: nombre, p_description: descripcion, p_icon_path: icono }, 'Grupo guardado.')
            }}
          >
            <div className="flex items-center gap-4">
              <StoredImage bucket="mesa-assets" path={icono} alt="Ícono del grupo" fallback={nombre || '?'} shape="hex" className="size-20 text-xl" />
              <ImagePicker
                label="Elegir ícono"
                onPick={async (blob) => {
                  const path = `${grupo.mesa_id}/groups/${grupo.id}-${crypto.randomUUID().slice(0, 8)}.webp`
                  await storage.upload('mesa-assets', path, blob)
                  setIcono(path)
                }}
              />
            </div>
            <TextField label="Nombre del grupo" maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <TextArea label="Descripción" rows={3} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || !nombre.trim()}>
                Guardar
              </Button>
              <Button onClick={() => setBorrar(true)}>Borrar grupo</Button>
            </div>
          </form>
        ) : grupo.description ? (
          <p className="m-0 whitespace-pre-wrap text-text-soft">{grupo.description}</p>
        ) : null}
        <section aria-label="Integrantes">
          <h3 className="m-0 mb-2 font-display text-lg">Integrantes</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {activos.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-control border border-line p-2" data-integrante={nombreDe(m)}>
                {esMaster && m.npc_id ? <CheckboxField label={`Marcar ${nombreDe(m)}`} checked={marcados.includes(m.id)} onChange={(e) => setMarcados(e.target.checked ? [...marcados, m.id] : marcados.filter((x) => x !== m.id))} /> : <span className="font-semibold">{nombreDe(m)}</span>}
                {m.npc_id ? <Badge>NPC</Badge> : null}
                <Badge color={m.role === 'lider' ? '#f0cb7e' : COLOR}>{ROL[m.role]}</Badge>
                {manda && m.character_id ? (
                  <span className="ml-auto flex flex-wrap gap-1">
                    <SelectField
                      label={`Rol de ${nombreDe(m)}`}
                      value={m.role}
                      onChange={(e) => void hacer('set_group_role', { p_member: m.id, p_role: e.target.value })}
                      options={(['lider', 'colider', 'integrante'] as const).map((r) => ({ value: r, label: ROL[r] }))}
                    />
                    {m.id !== yo?.id ? (
                      <Button disabled={accion.busy} onClick={() => void hacer('remove_group_members', { p_group: grupo.id, p_ids: [m.id] }, `${nombreDe(m)} salió del grupo.`)}>
                        Expulsar<span className="sr-only"> a {nombreDe(m)}</span>
                      </Button>
                    ) : null}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {esMaster && marcados.length > 0 ? (
            <div className="mt-2">
              <Button disabled={accion.busy} onClick={async () => { if (await hacer('remove_group_members', { p_group: grupo.id, p_ids: marcados }, 'NPC fuera del grupo.')) setMarcados([]) }}>
                Sacar del grupo ({marcados.length})
              </Button>
            </div>
          ) : null}
        </section>
        {pendientes.length > 0 ? (
          <section aria-label="Pendientes">
            <h3 className="m-0 mb-2 font-display text-lg">Pendientes</h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {pendientes.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2">
                  <span>{nombreDe(m)}</span>
                  <Badge>{m.status === 'invitado' ? 'Invitado' : 'Propuesto: decide el máster'}</Badge>
                  {esMaster && m.status === 'propuesto' ? (
                    <span className="ml-auto flex gap-2">
                      <Button disabled={accion.busy} onClick={() => void hacer('resolve_npc_proposal', { p_member: m.id, p_accept: true })}>Aceptar<span className="sr-only"> a {nombreDe(m)}</span></Button>
                      <Button disabled={accion.busy} onClick={() => void hacer('resolve_npc_proposal', { p_member: m.id, p_accept: false })}>Rechazar<span className="sr-only"> a {nombreDe(m)}</span></Button>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {manda ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Combobox label="Invitar a un personaje" options={fuera.map((p) => ({ value: p.id, label: p.name }))} value={invitar} onChange={setInvitar} emptyText="No hay a quién invitar." />
              </div>
              <Button disabled={!invitar || accion.busy} onClick={async () => { if (invitar && (await hacer('invite_to_group', { p_group: grupo.id, p_character: invitar }, 'Invitación enviada.'))) setInvitar(null) }}>
                Invitar
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Combobox label={esMaster ? 'Sumar un NPC' : 'Proponer un NPC (de tus conocidos)'} options={opcionesNpc.map((n) => ({ value: n.id, label: n.name }))} value={npc} onChange={setNpc} emptyText={esMaster ? 'No hay más NPC.' : 'Agrega NPC a tus Conocidos para proponerlos.'} />
              </div>
              <Button disabled={!npc || accion.busy} onClick={async () => { if (npc && (await hacer('propose_npc', { p_group: grupo.id, p_npc: npc }, esMaster ? 'NPC sumado.' : 'Propuesta enviada al máster.'))) setNpc(null) }}>
                {esMaster ? 'Sumar' : 'Proponer'}
              </Button>
            </div>
          </div>
        ) : null}
        {yo ? (
          <div>
            <Button disabled={accion.busy} onClick={async () => { if (await hacer('leave_group', { p_group: grupo.id }, 'Saliste del grupo.')) cerrar() }}>
              Salir del grupo
            </Button>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={borrar}
        onClose={() => setBorrar(false)}
        title={`Borrar ${grupo.name}`}
        body="El grupo y sus integrantes se borran. Los personajes no se tocan."
        confirmLabel="Borrar grupo"
        busy={accion.busy}
        onConfirm={async () => {
          if (await hacer('delete_group', { p_group: grupo.id }, 'Grupo borrado.')) cerrar()
        }}
      />
    </Dialog>
  )
}
