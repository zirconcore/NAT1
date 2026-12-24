import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useBackend, useDb } from '@/app/backend-context'
import type { CierreNegocio, CobroNegocio, Grupo, InvolucradoNegocio, Item, MiembroGrupo, MovimientoNegocio, Negocio, Npc, RolNegocio, TipoNegocio } from '@/data/api'
import { formatoMoneda } from '@/domain/rules/moneda'
import { CampoMoneda } from '@/features/dinero/Dinero'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { ConfirmDialog, Dialog } from '@/ui/Dialog'
import { CheckboxField, FormError, SelectField, TextArea, TextField } from '@/ui/form'
import { Icon } from '@/ui/Icon'
import { Badge, EmptyState, Loading, PageHeader, SoloLectura } from '@/ui/misc'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'

const COLOR = '#f0cb7e'
export const TIPOS: Record<TipoNegocio, string> = { tienda: 'Tienda', taller: 'Taller', taberna: 'Taberna o posada', gremio: 'Gremio', ruta: 'Ruta comercial', servicios: 'Servicios', otro: 'Otro' }
const ROLES: Record<RolNegocio, string> = { dueno: 'Dueño', socio: 'Socio', empleado: 'Empleado', proveedor: 'Proveedor', cliente: 'Cliente fijo' }
const ESTADOS: Record<Negocio['status'], { t: string; c: string }> = {
  propuesto: { t: 'Propuesto', c: '#c9b2f5' },
  activo: { t: 'Activo', c: '#86dcc0' },
  pausado: { t: 'Pausado', c: '#f0cb7e' },
  cerrado: { t: 'Cerrado', c: '#b3aaa3' },
}
const PERIODOS: Record<Negocio['maintenance_period'], string> = { sesion: 'por sesión', dia: 'por día', semana: 'por semana', mes: 'por mes' }
const FRECUENCIAS: Record<CobroNegocio['frequency'], string> = { transaccion: 'Por transacción', sesion: 'Por sesión', dia: 'Cada día', semana: 'Cada semana', mes: 'Cada mes' }

function useNegocios() {
  const db = useDb()
  const ctx = useMesa()
  return useQuery({
    queryKey: ['businesses', ctx.mesa.id],
    meta: { tables: ['businesses', 'business_members', 'business_charges', 'business_ledger', 'business_periods', 'groups'] },
    queryFn: async () => {
      const eq = { mesa_id: ctx.mesa.id }
      const [negocios, miembros, cobros, libro, pjs, grupos, npcs] = await Promise.all([
        db.select<Negocio>('businesses', { eq, order: [['name', 'asc']] }),
        db.select<InvolucradoNegocio>('business_members', { eq }),
        db.select<CobroNegocio>('business_charges', { eq }),
        db.select<MovimientoNegocio>('business_ledger', { eq, order: [['created_at', 'desc']], limit: 300 }),
        db.rpc<MiembroGrupo[]>('party', { p_mesa: ctx.mesa.id }),
        db.select<Grupo>('groups', { eq }),
        ctx.rol === 'master' ? db.select<Npc>('npcs', { eq }) : Promise.resolve([] as Npc[]),
      ])
      return { negocios, miembros, cobros, libro, pjs, grupos, npcs }
    },
  })
}
type Datos = NonNullable<ReturnType<typeof useNegocios>['data']>

const nombreInvolucrado = (d: Datos, m: InvolucradoNegocio | undefined) =>
  !m ? 'el negocio' : m.character_id ? (d.pjs.find((p) => p.id === m.character_id)?.name ?? 'Personaje') : m.npc_id ? (d.npcs.find((n) => n.id === m.npc_id)?.name ?? 'NPC') : `Grupo ${d.grupos.find((g) => g.id === m.group_id)?.name ?? ''}`

/** Negocios durante el juego (objetivo 29). */
export function Negocios() {
  const ctx = useMesa()
  const q = useNegocios()
  const [abierto, setAbierto] = useState<string | null>(null)
  const [editar, setEditar] = useState<Negocio | 'nuevo' | null>(null)
  const [proponer, setProponer] = useState(false)
  const esMaster = ctx.rol === 'master'
  const d = q.data
  return (
    <SoloLectura activo={ctx.cerrada}>
      <PageHeader
        title="Negocios"
        color={COLOR}
        subtitle="Tiendas, talleres y rutas: ventas con comisión, mantenimiento, cobros y reparto por participación."
        actions={
          esMaster ? (
            <Button variant="primary" color={COLOR} onClick={() => setEditar('nuevo')}>
              Nuevo negocio
            </Button>
          ) : ctx.miPersonaje?.status === 'approved' ? (
            <Button variant="primary" color={COLOR} onClick={() => setProponer(true)}>
              Proponer negocio
            </Button>
          ) : undefined
        }
      />
      {q.isPending ? <Loading /> : null}
      {d && d.negocios.length === 0 ? <EmptyState title="Sin negocios" body={esMaster ? 'Crea uno o espera propuestas de los jugadores.' : 'Propón uno: el máster lo aprueba.'} /> : null}
      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2 2xl:grid-cols-3" aria-label="Negocios">
        {d?.negocios.map((n) => {
          const e = ESTADOS[n.status]
          const abiertas = d.libro.filter((l) => l.business_id === n.id && l.kind === 'venta' && !l.period_id)
          return (
            <li key={n.id}>
              <button type="button" onClick={() => setAbierto(n.id)} className="flex h-full w-full items-center gap-3 rounded-card border border-line bg-surface-1 p-4 text-left hover:bg-surface-2" style={{ borderLeft: `3px solid ${COLOR}` }}>
                <StoredImage bucket="mesa-assets" path={n.logo_path} alt="" fallback={n.name} shape="square" className="size-14 text-lg" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-display text-lg font-semibold">{n.name}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
                    <Badge color={e.c}>{e.t}</Badge>
                    {TIPOS[n.kind]} · {abiertas.length} venta(s) sin cerrar
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {abierto && d ? <DetalleNegocio d={d} n={d.negocios.find((x) => x.id === abierto) ?? null} cerrar={() => setAbierto(null)} editar={(n) => setEditar(n)} /> : null}
      {editar && d ? <FormularioNegocio d={d} inicial={editar === 'nuevo' ? null : editar} cerrar={() => setEditar(null)} /> : null}
      {proponer ? <ProponerNegocio cerrar={() => setProponer(false)} /> : null}
    </SoloLectura>
  )
}

function ProponerNegocio({ cerrar }: { cerrar: () => void }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState<TipoNegocio>('tienda')
  const [descripcion, setDescripcion] = useState('')
  return (
    <Dialog open onClose={cerrar} title="Proponer negocio">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await accion.run(() => db.rpc('propose_business', { p_character: ctx.miPersonaje?.id, p_name: nombre, p_kind: tipo, p_description: descripcion }))
          if (r.ok) {
            await qc.invalidateQueries()
            toast('Propuesta enviada al máster.')
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        <TextField label="Nombre del negocio" required maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <SelectField label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoNegocio)} options={Object.entries(TIPOS).map(([value, label]) => ({ value, label }))} />
        <TextArea label="Descripción" rows={3} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        <p className="m-0 text-sm text-text-muted">Quedas como dueño al 100 %. El máster lo aprueba y ajusta los detalles.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || !nombre.trim()}>
            Proponer
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

type MiembroForm = { id?: string; ref: string; quien: string; role: RolNegocio; share_pct: string }
type CobroForm = { label: string; amount_kind: CobroNegocio['amount_kind']; amount: number; pct: string; dice: string; dice_unit: number; frequency: CobroNegocio['frequency']; payer: string; receiver: string; service: string; items: { item_id: string; qty: number }[] }

/** El máster crea y edita negocios: datos, involucrados con participación y cobros. */
function FormularioNegocio({ d, inicial, cerrar }: { d: Datos; inicial: Negocio | null; cerrar: () => void }) {
  const ctx = useMesa()
  const db = useDb()
  const { storage } = useBackend()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const items = useQuery({ queryKey: ['items', ctx.mesa.id, 'negocio'], queryFn: () => db.select<Item>('items', { eq: { mesa_id: ctx.mesa.id }, order: [['name', 'asc']] }) })
  const config = ctx.config
  const [v, setV] = useState({
    name: inicial?.name ?? '',
    kind: inicial?.kind ?? ('tienda' as TipoNegocio),
    description: inicial?.description ?? '',
    logo_path: inicial?.logo_path ?? null,
    status: (inicial?.status === 'propuesto' ? 'activo' : (inicial?.status ?? 'activo')) as Negocio['status'],
    commission_pct: String(inicial?.commission_pct ?? 0),
    maintenance: inicial?.maintenance ?? 0,
    maintenance_period: inicial?.maintenance_period ?? 'semana',
    performance_roll: inicial?.performance_roll ?? false,
  })
  const clave = (m: InvolucradoNegocio) => (m.character_id ? `pj:${m.character_id}` : m.npc_id ? `npc:${m.npc_id}` : `grupo:${m.group_id}`)
  const [miembros, setMiembros] = useState<MiembroForm[]>(() =>
    d.miembros.filter((m) => m.business_id === inicial?.id).map((m) => ({ id: m.id, ref: m.id, quien: clave(m), role: m.role, share_pct: String(m.share_pct) })),
  )
  const [cobros, setCobros] = useState<CobroForm[]>(() =>
    d.cobros
      .filter((c) => c.business_id === inicial?.id)
      .map((c) => ({ label: c.label, amount_kind: c.amount_kind, amount: c.amount, pct: String(c.pct), dice: c.dice ?? '1d6', dice_unit: c.dice_unit, frequency: c.frequency, payer: c.payer ?? '', receiver: c.receiver ?? '', service: c.service, items: c.items })),
  )
  const quienes = [
    ...d.pjs.filter((p) => p.status === 'approved').map((p) => ({ value: `pj:${p.id}`, label: p.name })),
    ...d.npcs.map((n) => ({ value: `npc:${n.id}`, label: `${n.name} (NPC)` })),
    ...d.grupos.map((g) => ({ value: `grupo:${g.id}`, label: `Grupo ${g.name}` })),
  ]
  const suma = miembros.filter((m) => m.role === 'dueno' || m.role === 'socio').reduce((t, m) => t + (Number(m.share_pct) || 0), 0)
  const hayDuenos = miembros.some((m) => m.role === 'dueno' || m.role === 'socio')
  const opcionesPago = [{ value: '', label: 'El negocio' }, ...miembros.map((m) => ({ value: m.ref, label: quienes.find((q) => q.value === m.quien)?.label ?? 'Involucrado' }))]
  if (!config) return null
  return (
    <Dialog open onClose={cerrar} title={inicial ? `Editar ${inicial.name}` : 'Nuevo negocio'} wide>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const p_members = miembros.map((m) => {
            const [tipo, id] = m.quien.split(':')
            return { ...(m.id ? { id: m.id } : { ref: m.ref }), [tipo === 'pj' ? 'character_id' : tipo === 'npc' ? 'npc_id' : 'group_id']: id, role: m.role, share_pct: Number(m.share_pct) || 0 }
          })
          const p_charges = cobros.map((c) => ({ ...c, pct: Number(c.pct) || 0, payer: c.payer || null, receiver: c.receiver || null }))
          const r = await accion.run(() =>
            db.rpc<string>('save_business', { p_business: inicial?.id ?? null, p_data: { ...v, mesa_id: ctx.mesa.id, commission_pct: Number(v.commission_pct) || 0, logo_path: v.logo_path ?? '' }, p_members, p_charges }),
          )
          if (r.ok) {
            await qc.invalidateQueries()
            toast('Negocio guardado.')
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        <div className="flex items-center gap-4">
          <StoredImage bucket="mesa-assets" path={v.logo_path} alt="Logo del negocio" fallback={v.name || '?'} shape="square" className="size-20 text-xl" />
          <ImagePicker
            label="Elegir logo"
            onPick={async (blob) => {
              const path = `${ctx.mesa.id}/businesses/${crypto.randomUUID()}.webp`
              await storage.upload('mesa-assets', path, blob)
              setV((x) => ({ ...x, logo_path: path }))
            }}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label="Nombre del negocio" required maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          <SelectField label="Tipo" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as TipoNegocio })} options={Object.entries(TIPOS).map(([value, label]) => ({ value, label }))} />
          <SelectField label="Estado" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Negocio['status'] })} options={(['activo', 'pausado', 'cerrado'] as const).map((s) => ({ value: s, label: ESTADOS[s].t }))} />
        </div>
        <TextArea label="Descripción" rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr_12rem]">
          <TextField label="Comisión por venta (%)" type="number" inputMode="decimal" min={0} max={100} value={v.commission_pct} onChange={(e) => setV({ ...v, commission_pct: e.target.value })} />
          <CampoMoneda config={config} label="Mantenimiento" valor={v.maintenance} onChange={(maintenance) => setV((x) => ({ ...x, maintenance }))} />
          <SelectField label="Cada cuánto" value={v.maintenance_period} onChange={(e) => setV({ ...v, maintenance_period: e.target.value as Negocio['maintenance_period'] })} options={Object.entries(PERIODOS).map(([value, label]) => ({ value, label }))} />
        </div>
        <CheckboxField label="Tirada de rendimiento al cerrar (d100 + días trabajados)" checked={v.performance_roll} onChange={(e) => setV({ ...v, performance_roll: e.target.checked })} />
        <fieldset className="m-0 flex flex-col gap-2 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold">Involucrados</legend>
          {miembros.map((m, i) => (
            <div key={m.ref} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_10rem_7rem_auto]">
              <SelectField label={`Involucrado ${i + 1}`} value={m.quien} onChange={(e) => setMiembros(miembros.map((x, j) => (j === i ? { ...x, quien: e.target.value } : x)))} options={quienes} />
              <SelectField label="Rol" value={m.role} onChange={(e) => setMiembros(miembros.map((x, j) => (j === i ? { ...x, role: e.target.value as RolNegocio } : x)))} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
              <TextField label="Participación %" type="number" inputMode="decimal" min={0} max={100} disabled={m.role !== 'dueno' && m.role !== 'socio'} value={m.share_pct} onChange={(e) => setMiembros(miembros.map((x, j) => (j === i ? { ...x, share_pct: e.target.value } : x)))} />
              <button type="button" className="min-h-11 rounded-control px-3 text-sm font-semibold text-[#f49a96]" onClick={() => setMiembros(miembros.filter((_, j) => j !== i))}>
                Quitar<span className="sr-only"> involucrado {i + 1}</span>
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={quienes.length === 0} onClick={() => setMiembros([...miembros, { ref: crypto.randomUUID(), quien: quienes[0]?.value ?? '', role: miembros.length === 0 ? 'dueno' : 'socio', share_pct: miembros.length === 0 ? '100' : '0' }])}>
              Agregar involucrado
            </Button>
            {hayDuenos ? (
              <span className="text-sm font-semibold" style={{ color: suma === 100 ? '#86dcc0' : '#f49a96' }} aria-live="polite">
                Dueños y socios: {suma} % {suma === 100 ? '' : '(debe sumar 100 %)'}
              </span>
            ) : null}
          </div>
        </fieldset>
        <fieldset className="m-0 flex flex-col gap-3 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold">Cobros</legend>
          {cobros.map((c, i) => {
            const set = (x: Partial<CobroForm>) => setCobros(cobros.map((y, j) => (j === i ? { ...y, ...x } : y)))
            return (
              <div key={i} className="flex flex-col gap-2 rounded-control border border-line p-2">
                <div className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem]">
                  <TextField label={`Cobro ${i + 1}`} maxLength={80} value={c.label} onChange={(e) => set({ label: e.target.value })} />
                  <SelectField label="Cuánto" value={c.amount_kind} onChange={(e) => set({ amount_kind: e.target.value as CobroForm['amount_kind'] })} options={[{ value: 'fijo', label: 'Monto fijo' }, { value: 'porcentaje', label: 'Porcentaje de ventas' }, { value: 'tirada', label: 'Tirada' }]} />
                  <SelectField label="Cada cuánto" value={c.frequency} onChange={(e) => set({ frequency: e.target.value as CobroForm['frequency'] })} options={Object.entries(FRECUENCIAS).map(([value, label]) => ({ value, label }))} />
                </div>
                {c.amount_kind === 'fijo' ? <CampoMoneda config={config} label="Monto" valor={c.amount} onChange={(amount) => set({ amount })} /> : null}
                {c.amount_kind === 'porcentaje' ? <TextField className="w-40" label="Porcentaje (%)" type="number" inputMode="decimal" min={0} max={100} value={c.pct} onChange={(e) => set({ pct: e.target.value })} /> : null}
                {c.amount_kind === 'tirada' ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <TextField className="w-32" label="Dados" hint="Se tiran al cerrar" value={c.dice} onChange={(e) => set({ dice: e.target.value })} />
                    <SelectField
                      className="w-40"
                      label="En"
                      value={String(c.dice_unit)}
                      onChange={(e) => set({ dice_unit: Number(e.target.value) })}
                      options={[...config.currency].sort((a, b) => b.value - a.value).map((m) => ({ value: String(m.value), label: m.name }))}
                    />
                  </div>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-2">
                  <SelectField label="Quién paga" value={c.payer} onChange={(e) => set({ payer: e.target.value })} options={opcionesPago} />
                  <SelectField label="Quién recibe" value={c.receiver} onChange={(e) => set({ receiver: e.target.value })} options={opcionesPago} />
                </div>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr]">
                  <SelectField
                    label="Ítem que se entrega (opcional)"
                    value={c.items[0]?.item_id ?? ''}
                    onChange={(e) => set({ items: e.target.value ? [{ item_id: e.target.value, qty: c.items[0]?.qty ?? 1 }] : [] })}
                    options={[{ value: '', label: 'Ninguno' }, ...(items.data ?? []).map((it) => ({ value: it.id, label: it.name }))]}
                  />
                  {c.items[0] ? <TextField label="Cantidad del ítem" type="number" min={1} value={String(c.items[0].qty)} onChange={(e) => set({ items: [{ item_id: c.items[0]?.item_id ?? '', qty: Math.max(1, Math.trunc(Number(e.target.value) || 1)) }] })} /> : null}
                </div>
                <TextField label="Servicio (opcional)" value={c.service} onChange={(e) => set({ service: e.target.value })} placeholder="Protección de la guardia" />
                <button type="button" className="min-h-11 self-start rounded-control px-3 text-sm font-semibold text-[#f49a96]" onClick={() => setCobros(cobros.filter((_, j) => j !== i))}>
                  Quitar cobro {i + 1}
                </button>
              </div>
            )
          })}
          <div>
            <Button onClick={() => setCobros([...cobros, { label: 'Impuesto', amount_kind: 'fijo', amount: 0, pct: '0', dice: '1d6', dice_unit: 1, frequency: 'semana', payer: '', receiver: '', service: '', items: [] }])}>Agregar cobro</Button>
          </div>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || !v.name.trim() || (hayDuenos && suma !== 100)}>
            Guardar negocio
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function DetalleNegocio({ d, n, cerrar, editar }: { d: Datos; n: Negocio | null; cerrar: () => void; editar: (n: Negocio) => void }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [monto, setMonto] = useState(0)
  const [nota, setNota] = useState('')
  const [clave, setClave] = useState(0)
  const [cierre, setCierre] = useState(false)
  const [borrar, setBorrar] = useState(false)
  const esMaster = ctx.rol === 'master'
  const config = ctx.config
  if (!n || !config) return null
  const miembros = d.miembros.filter((m) => m.business_id === n.id)
  const cobros = d.cobros.filter((c) => c.business_id === n.id)
  const libro = d.libro.filter((l) => l.business_id === n.id)
  const dinero = (x: number) => formatoMoneda(config, x)
  return (
    <Dialog open onClose={cerrar} title={n.name} wide>
      <div className="flex flex-col gap-4">
        <FormError message={accion.error} />
        <p className="m-0 flex flex-wrap items-center gap-2 text-text-soft">
          <Badge color={ESTADOS[n.status].c}>{ESTADOS[n.status].t}</Badge>
          {TIPOS[n.kind]} · comisión {Number(n.commission_pct)} % · mantenimiento {dinero(n.maintenance)} {PERIODOS[n.maintenance_period]}
          {n.performance_roll ? ' · con tirada de rendimiento' : ''}
        </p>
        {n.description ? <p className="m-0 whitespace-pre-wrap text-text-soft">{n.description}</p> : null}
        {esMaster && n.status === 'propuesto' ? (
          <div className="flex flex-wrap gap-2 rounded-control bg-[#c9b2f5]/10 p-3">
            <span className="self-center font-semibold">Propuesta de un jugador</span>
            <Button variant="primary" color="#86dcc0" disabled={accion.busy} onClick={async () => { if ((await accion.run(() => db.rpc('approve_business', { p_business: n.id, p_accept: true }))).ok) await qc.invalidateQueries() }}>
              Aprobar
            </Button>
            <Button disabled={accion.busy} onClick={async () => { if ((await accion.run(() => db.rpc('approve_business', { p_business: n.id, p_accept: false }))).ok) { await qc.invalidateQueries(); cerrar() } }}>
              Rechazar
            </Button>
          </div>
        ) : null}
        <section aria-label="Involucrados">
          <h3 className="m-0 mb-1 font-display text-lg">Involucrados</h3>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {miembros.map((m) => (
              <li key={m.id} className="rounded-full border border-line px-3 py-1 text-sm">
                {nombreInvolucrado(d, m)} · {ROLES[m.role]}
                {m.role === 'dueno' || m.role === 'socio' ? ` ${Number(m.share_pct)} %` : ''}
              </li>
            ))}
          </ul>
          {cobros.length > 0 ? (
            <ul className="m-0 mt-2 pl-5 text-sm text-text-soft">
              {cobros.map((c) => (
                <li key={c.id}>
                  {c.label}: {c.amount_kind === 'fijo' ? dinero(c.amount) : c.amount_kind === 'porcentaje' ? `${Number(c.pct)} % de las ventas` : c.dice} · {FRECUENCIAS[c.frequency].toLowerCase()} · paga{' '}
                  {nombreInvolucrado(d, miembros.find((m) => m.id === c.payer))}, recibe {nombreInvolucrado(d, miembros.find((m) => m.id === c.receiver))}
                  {c.service ? ` · ${c.service}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        {n.status === 'activo' ? (
          <form
            className="flex flex-col gap-2 rounded-control border border-line p-3"
            onSubmit={async (e) => {
              e.preventDefault()
              const r = await accion.run(() => db.rpc('record_sale', { p_business: n.id, p_amount: monto, p_note: nota }))
              if (r.ok) {
                await qc.invalidateQueries()
                toast(`Venta registrada: ${dinero(monto)}.`)
                setMonto(0)
                setNota('')
                setClave((k) => k + 1)
              }
            }}
          >
            <h3 className="m-0 font-display text-lg">Registrar venta</h3>
            <CampoMoneda key={clave} config={config} label="Monto de la venta" valor={monto} onChange={setMonto} hint={monto > 0 ? `Comisión del negocio: ${dinero(Math.floor((monto * Number(n.commission_pct)) / 100))}` : undefined} />
            <TextField label="Detalle" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Barril de cerveza" />
            <div>
              <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || monto <= 0}>
                Registrar
              </Button>
            </div>
          </form>
        ) : null}
        <section aria-label="Libro de movimientos">
          <h3 className="m-0 mb-1 font-display text-lg">Libro de movimientos</h3>
          {libro.length === 0 ? <p className="m-0 text-sm text-text-muted">Sin movimientos.</p> : null}
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {libro.slice(0, 40).map((l) => (
              <li key={l.id} className="flex flex-wrap gap-2 border-b border-line py-1">
                <span className="font-semibold">{l.kind === 'venta' ? 'Venta' : l.kind === 'cierre' ? 'Cierre' : l.kind === 'cobro' ? 'Cobro' : 'Ajuste'}</span>
                <span className="tabular">{dinero(l.amount)}</span>
                {l.commission ? <span className="text-text-muted">comisión {dinero(l.commission)}</span> : null}
                {l.note ? <span className="text-text-soft">{l.note}</span> : null}
                {l.member_id ? <span className="text-text-muted">· {nombreInvolucrado(d, miembros.find((m) => m.id === l.member_id))}</span> : null}
                {!l.period_id && l.kind === 'venta' ? <Badge color={COLOR}>Sin cerrar</Badge> : null}
              </li>
            ))}
          </ul>
        </section>
        {esMaster ? (
          <div className="flex flex-wrap gap-2">
            {n.status !== 'propuesto' ? (
              <Button variant="primary" color={COLOR} onClick={() => setCierre(true)}>
                Cerrar periodo
              </Button>
            ) : null}
            <Button onClick={() => { editar(n); cerrar() }}>Editar</Button>
            <Button onClick={() => setBorrar(true)}>Borrar negocio</Button>
          </div>
        ) : null}
      </div>
      {cierre ? <CerrarPeriodo d={d} n={n} cerrar={() => setCierre(false)} /> : null}
      <ConfirmDialog
        open={borrar}
        onClose={() => setBorrar(false)}
        title={`Borrar ${n.name}`}
        body="Se borra el negocio con su libro de movimientos. Los saldos ya repartidos no cambian."
        confirmLabel="Borrar negocio"
        busy={accion.busy}
        onConfirm={async () => {
          if ((await accion.run(() => db.rpc('delete_business', { p_business: n.id }))).ok) {
            await qc.invalidateQueries()
            cerrar()
          }
        }}
      />
    </Dialog>
  )
}

/** Cerrar periodo: el máster ve el cálculo (ingresos − mantenimiento ± rendimiento) y confirma. */
function CerrarPeriodo({ d, n, cerrar }: { d: Datos; n: Negocio; cerrar: () => void }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [dias, setDias] = useState('7')
  const [tirada, setTirada] = useState('')
  const [virtual, setVirtual] = useState(false)
  const [vista, setVista] = useState<CierreNegocio | null>(null)
  const config = ctx.config
  if (!config) return null
  const dinero = (x: number) => formatoMoneda(config, x)
  const miembros = d.miembros.filter((m) => m.business_id === n.id)
  const nombre = (id: string | null) => nombreInvolucrado(d, miembros.find((m) => m.id === id))
  return (
    <Dialog open onClose={cerrar} title={`Cerrar periodo de ${n.name}`}>
      <div className="flex flex-col gap-3">
        <FormError message={accion.error} />
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const r = await accion.run(() => db.rpc<CierreNegocio>('preview_close_period', { p_business: n.id, p_days: Math.trunc(Number(dias) || 0), p_roll: tirada === '' ? null : Math.trunc(Number(tirada)), p_virtual: virtual }))
            if (r.ok) setVista(r.value)
          }}
        >
          <TextField className="w-32" label="Días trabajados" type="number" inputMode="numeric" min={0} max={365} value={dias} onChange={(e) => setDias(e.target.value)} />
          {n.performance_roll ? (
            <>
              {!virtual ? <TextField className="w-36" label="Lo que salió en el d100" type="number" inputMode="numeric" min={1} max={100} value={tirada} onChange={(e) => setTirada(e.target.value)} /> : null}
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5" checked={virtual} onChange={(e) => setVirtual(e.target.checked)} />
                <Icon name="dado" size={18} /> Dado virtual
              </label>
            </>
          ) : null}
          <Button type="submit" disabled={accion.busy || (n.performance_roll && !virtual && tirada === '')}>
            Calcular
          </Button>
        </form>
        {vista ? (
          <section aria-label="Cálculo del cierre" className="rounded-control border border-line p-3" data-cierre>
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              <dt>Ventas ({vista.sales_count})</dt>
              <dd className="m-0 text-right tabular">{dinero(vista.sales)}</dd>
              <dt>Comisión del negocio</dt>
              <dd className="m-0 text-right tabular">{dinero(vista.commission)}</dd>
              {vista.charges.map((c, i) => (
                <div key={i} className="contents">
                  <dt>
                    {c.label} ({nombre(c.payer)} → {nombre(c.receiver)})
                  </dt>
                  <dd className="m-0 text-right tabular">{dinero(c.amount)}</dd>
                </div>
              ))}
              <dt className="font-semibold">Ingresos del negocio</dt>
              <dd className="m-0 text-right font-semibold tabular">{dinero(vista.income)}</dd>
              {vista.roll !== null ? (
                <>
                  <dt>Rendimiento: d100 {vista.roll} + {vista.days} días = {vista.roll_total}</dt>
                  <dd className="m-0 text-right tabular">{vista.maintenance_factor === 0 ? 'cubre el mantenimiento' : `paga ×${vista.maintenance_factor}`}</dd>
                </>
              ) : null}
              <dt>Mantenimiento</dt>
              <dd className="m-0 text-right tabular">−{dinero(vista.maintenance)}</dd>
              {vista.extra ? (
                <>
                  <dt>Ganancia extra ({vista.extra_dice} × 5)</dt>
                  <dd className="m-0 text-right tabular">+{dinero(vista.extra)}</dd>
                </>
              ) : null}
              <dt className="font-bold">Resultado</dt>
              <dd className="m-0 text-right font-bold tabular" style={{ color: vista.net >= 0 ? '#86dcc0' : '#f49a96' }}>
                {dinero(vista.net)}
              </dd>
            </dl>
            <h4 className="m-0 mt-3 font-semibold">Reparto</h4>
            <ul className="m-0 pl-5 text-sm">
              {vista.sellers.map((s) => (
                <li key={`v-${s.member_id}`}>
                  {nombre(s.member_id)}: {dinero(s.amount)} de sus ventas
                </li>
              ))}
              {vista.split.map((s) => (
                <li key={s.member_id}>
                  {nombre(s.member_id)} ({Number(s.share_pct)} %): {dinero(s.amount)}
                </li>
              ))}
              {vista.split.length === 0 ? <li>Sin dueños ni socios: el resultado no se reparte.</li> : null}
            </ul>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button onClick={cerrar}>Cancelar</Button>
              <Button
                variant="primary"
                color={COLOR}
                disabled={accion.busy}
                onClick={async () => {
                  const r = await accion.run(() => db.rpc('close_period', { p_period: vista.period_id }))
                  if (r.ok) {
                    await qc.invalidateQueries()
                    toast('Periodo cerrado: el dinero llegó a los saldos.')
                    cerrar()
                  }
                }}
              >
                Confirmar cierre
              </Button>
            </div>
          </section>
        ) : null}
      </div>
    </Dialog>
  )
}
