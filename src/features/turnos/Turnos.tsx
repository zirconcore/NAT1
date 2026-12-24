import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Combate, Npc, ParticipanteCombate, Personaje } from '@/data/api'
import { pendientes, necesitaDesempate, ordenarIniciativa } from '@/domain/rules/turnos'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { CheckboxField, FormError, SelectField, TextField } from '@/ui/form'
import { Icon } from '@/ui/Icon'
import { Badge, Card, EmptyState, Loading, PageHeader } from '@/ui/misc'
import { useToast } from '@/ui/Toast'

const COLOR = '#f0cb7e'

function useCombate() {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['combate', mesa.id],
    meta: { tables: ['combats', 'combat_participants'] },
    queryFn: async () => {
      const [c] = await db.select<Combate>('combats', { eq: { mesa_id: mesa.id }, order: [['created_at', 'desc']], limit: 1 })
      if (!c || c.status === 'terminado') return { combate: null, participantes: [] as ParticipanteCombate[] }
      const participantes = await db.select<ParticipanteCombate>('combat_participants', { eq: { combat_id: c.id } })
      return { combate: c, participantes }
    },
  })
}

function useCandidatos(activo: boolean) {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['candidatos-combate', mesa.id],
    enabled: activo,
    meta: { tables: ['characters', 'npcs'] },
    queryFn: async () => {
      const [pjs, npcs] = await Promise.all([
        db.select<Personaje>('characters', { eq: { mesa_id: mesa.id, archived_at: null, status: 'approved' }, order: [['name', 'asc']] }),
        db.select<Npc>('npcs', { eq: { mesa_id: mesa.id }, order: [['name', 'asc']] }),
      ])
      return { pjs, npcs }
    },
  })
}

/** Turnos (objetivo 18): iniciativa con dado físico o virtual, desempates y orden de la ronda. */
export function Turnos() {
  const ctx = useMesa()
  const q = useCombate()
  const esMaster = ctx.rol === 'master'
  const [iniciar, setIniciar] = useState(false)
  if (q.isPending) return <Loading />
  const { combate, participantes } = q.data ?? { combate: null, participantes: [] }
  return (
    <>
      <PageHeader
        title="Turnos"
        color={COLOR}
        subtitle={combate ? (combate.status === 'iniciativa' ? 'Cada uno escribe lo que sacó en su d20 o usa el dado virtual.' : `Ronda ${combate.round}`) : 'Orden de los turnos durante un combate.'}
        actions={!combate && esMaster ? <Button variant="primary" color={COLOR} disabled={ctx.cerrada} onClick={() => setIniciar(true)}>Iniciar combate</Button> : undefined}
      />
      {!combate ? (
        <EmptyState
          title="No hay combate en curso"
          body={esMaster ? (ctx.cerrada ? 'Abre la mesa para iniciar un combate.' : 'Pulsa «Iniciar combate» y elige a los participantes.') : 'Cuando el máster inicie un combate, aquí tirarás tu iniciativa.'}
        />
      ) : combate.status === 'iniciativa' ? (
        <Iniciativa combate={combate} participantes={participantes} />
      ) : (
        <Ronda combate={combate} participantes={participantes} />
      )}
      {iniciar ? <IniciarCombate cerrar={() => setIniciar(false)} /> : null}
    </>
  )
}

function IniciarCombate({ cerrar }: { cerrar: () => void }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  const c = useCandidatos(true)
  const [pjs, setPjs] = useState<string[] | null>(null)
  const [npcs, setNpcs] = useState<string[]>([])
  const elegidosPj = pjs ?? (c.data?.pjs.map((p) => p.id) ?? [])
  const alternar = (lista: string[], id: string, on: boolean) => (on ? [...lista, id] : lista.filter((x) => x !== id))
  return (
    <Dialog open onClose={cerrar} title="Iniciar combate">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await accion.run(() => db.rpc('start_combat', { p_mesa: ctx.mesa.id, p_characters: elegidosPj, p_npcs: npcs }))
          if (r.ok) {
            await qc.invalidateQueries({ queryKey: ['combate', ctx.mesa.id] })
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        {c.isPending ? <Loading /> : null}
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1 font-semibold">Personajes</legend>
          {c.data?.pjs.length === 0 ? <p className="m-0 text-sm text-text-muted">No hay personajes aprobados.</p> : null}
          {c.data?.pjs.map((p) => (
            <CheckboxField key={p.id} label={p.name} checked={elegidosPj.includes(p.id)} onChange={(e) => setPjs(alternar(elegidosPj, p.id, e.target.checked))} />
          ))}
        </fieldset>
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1 font-semibold">NPC</legend>
          {c.data?.npcs.length === 0 ? <p className="m-0 text-sm text-text-muted">La mesa no tiene NPC.</p> : null}
          {c.data?.npcs.map((n) => (
            <CheckboxField key={n.id} label={n.name} checked={npcs.includes(n.id)} onChange={(e) => setNpcs(alternar(npcs, n.id, e.target.checked))} />
          ))}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || elegidosPj.length + npcs.length === 0}>
            Iniciar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** ¿Quien mira puede tirar por este participante? El máster por todos; el jugador por su personaje. */
function useMio() {
  const ctx = useMesa()
  return (p: ParticipanteCombate) => ctx.rol === 'master' || (p.character_id !== null && p.character_id === ctx.miPersonaje?.id)
}

function Tirar({ p, campo }: { p: ParticipanteCombate; campo: 'iniciativa' | 'desempate' }) {
  const db = useDb()
  const qc = useQueryClient()
  const { mesa } = useMesa()
  const { anunciar } = useToast()
  const accion = useAccion()
  const [valor, setValor] = useState('')
  const rpc = campo === 'iniciativa' ? 'set_initiative' : 'set_tiebreak'
  const enviar = async (virtual: boolean) => {
    const r = await accion.run(() => db.rpc<number>(rpc, { p_participant: p.id, p_value: virtual ? 0 : Math.trunc(Number(valor)), p_virtual: virtual }))
    if (r.ok) {
      setValor('')
      anunciar(`${p.name}: ${campo === 'iniciativa' ? 'iniciativa' : 'desempate'} ${r.value}${virtual ? ' (dado virtual)' : ''}`)
      await qc.invalidateQueries({ queryKey: ['combate', mesa.id] })
    }
  }
  const etiqueta = campo === 'iniciativa' ? `Iniciativa de ${p.name}` : `Desempate de ${p.name}`
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void enviar(false)
      }}
    >
      <TextField className="w-28" label={etiqueta} type="number" inputMode="numeric" min={campo === 'desempate' ? 1 : undefined} value={valor} onChange={(e) => setValor(e.target.value)} error={accion.error ?? undefined} />
      <Button type="submit" disabled={accion.busy || valor === ''}>
        Guardar<span className="sr-only"> {etiqueta.toLowerCase()}</span>
      </Button>
      <Button disabled={accion.busy} onClick={() => void enviar(true)}>
        <Icon name="dado" size={18} />
        Dado virtual<span className="sr-only"> para {etiqueta.toLowerCase()}</span>
      </Button>
    </form>
  )
}

function Iniciativa({ combate, participantes }: { combate: Combate; participantes: ParticipanteCombate[] }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  const esMio = useMio()
  const esMaster = ctx.rol === 'master'
  const orden = ordenarIniciativa(participantes)
  const { faltan, empates } = pendientes(participantes)
  const refrescar = () => qc.invalidateQueries({ queryKey: ['combate', ctx.mesa.id] })
  return (
    <div className="flex flex-col gap-4">
      <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Iniciativa">
        {orden.map((p) => {
          const empate = necesitaDesempate(p, participantes)
          return (
            <li key={p.id} data-participante={p.name} className="rounded-card border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{p.name}</span>
                {p.npc_id ? <Badge>NPC</Badge> : null}
                <span className="ml-auto font-display text-2xl font-bold tabular" aria-label={p.initiative === null ? 'Sin iniciativa' : `Iniciativa ${p.initiative}`}>
                  {p.initiative ?? '—'}
                </span>
                {p.tiebreak.length > 0 ? <span className="text-sm text-text-muted">desempate {p.tiebreak.join(' · ')}</span> : null}
                {esMaster ? <Quitar p={p} /> : null}
              </div>
              {esMio(p) && (esMaster || p.initiative === null) ? (
                <div className="mt-2">
                  <Tirar p={p} campo="iniciativa" />
                </div>
              ) : null}
              {empate ? (
                <div className="mt-2 rounded-control bg-[#f0cb7e]/10 p-2">
                  <p className="m-0 mb-1 text-sm font-semibold text-[#f0cb7e]">Empate: tira otro d20 para desempatar.</p>
                  {esMio(p) ? <Tirar p={p} campo="desempate" /> : <p className="m-0 text-sm text-text-muted">Esperando su tirada.</p>}
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
      {esMaster ? (
        <Card>
          <FormError message={accion.error} />
          <p className="m-0 mb-3 text-text-soft" aria-live="polite">
            {faltan.length > 0 ? `Falta la iniciativa de ${faltan.map((p) => p.name).join(', ')}.` : empates.length > 0 ? `Empate entre ${empates.map((p) => p.name).join(', ')}.` : 'Todo listo para empezar.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={accion.busy || !participantes.some((p) => p.npc_id && (p.initiative === null || necesitaDesempate(p, participantes)))} onClick={async () => { if ((await accion.run(() => db.rpc('roll_npc_initiatives', { p_combat: combate.id }))).ok) await refrescar() }}>
              <Icon name="dado" size={18} />
              Tirar d20 para los NPC
            </Button>
            <AgregarParticipante combate={combate} participantes={participantes} />
            <Button variant="primary" color={COLOR} disabled={accion.busy || faltan.length > 0 || empates.length > 0} onClick={async () => { if ((await accion.run(() => db.rpc('begin_rounds', { p_combat: combate.id }))).ok) await refrescar() }}>
              Empezar rondas
            </Button>
            <Terminar combate={combate} />
          </div>
        </Card>
      ) : null}
    </div>
  )
}

function Ronda({ combate, participantes }: { combate: Combate; participantes: ParticipanteCombate[] }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  const { anunciar } = useToast()
  const esMaster = ctx.rol === 'master'
  const orden = [...participantes].filter((p) => p.order_index !== null).sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
  const actual = orden[combate.current_index]
  const refrescar = () => qc.invalidateQueries()
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 font-display text-xl" aria-live="polite" data-turno-actual>
        Turno de <strong style={{ color: COLOR }}>{actual?.name ?? '—'}</strong>
      </p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label={`Orden de la ronda ${combate.round}`}>
        {orden.map((p, i) => (
          <li
            key={p.id}
            aria-current={i === combate.current_index ? 'true' : undefined}
            data-participante={p.name}
            className={`flex flex-wrap items-center gap-2 rounded-card border p-3 ${i === combate.current_index ? 'border-[#f0cb7e] bg-[#f0cb7e]/10' : 'border-line bg-surface'}`}
          >
            <span className="w-6 text-right font-display text-text-muted tabular">{i + 1}</span>
            <span className="font-semibold">{p.name}</span>
            {p.npc_id ? <Badge>NPC</Badge> : null}
            <span className="text-sm text-text-muted">iniciativa {p.initiative ?? '—'}</span>
            {esMaster ? (
              <span className="ml-auto flex flex-wrap gap-1">
                <MoverBoton p={p} delta={-1} disabled={i === 0} />
                <MoverBoton p={p} delta={1} disabled={i === orden.length - 1} />
                <Quitar p={p} />
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {esMaster ? (
        <Card>
          <FormError message={accion.error} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              color={COLOR}
              disabled={accion.busy || orden.length === 0}
              onClick={async () => {
                const r = await accion.run(() => db.rpc('next_turn', { p_combat: combate.id }))
                if (r.ok) {
                  await refrescar()
                  const siguiente = orden[(combate.current_index + 1) % orden.length]
                  if (siguiente) anunciar(`Turno de ${siguiente.name}`)
                }
              }}
            >
              Siguiente turno
            </Button>
            <AgregarParticipante combate={combate} participantes={participantes} />
            <Terminar combate={combate} />
          </div>
        </Card>
      ) : null}
    </div>
  )
}

function MoverBoton({ p, delta, disabled }: { p: ParticipanteCombate; delta: -1 | 1; disabled: boolean }) {
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  return (
    <button
      type="button"
      disabled={disabled || accion.busy}
      className="inline-flex size-11 items-center justify-center rounded-control border border-line text-text-soft hover:bg-surface-2 disabled:opacity-40"
      onClick={async () => {
        if ((await accion.run(() => db.rpc('move_participant', { p_participant: p.id, p_delta: delta }))).ok) await qc.invalidateQueries()
      }}
    >
      <span aria-hidden="true">{delta < 0 ? '↑' : '↓'}</span>
      <span className="sr-only">
        {delta < 0 ? 'Subir' : 'Bajar'} a {p.name}
      </span>
    </button>
  )
}

function Quitar({ p }: { p: ParticipanteCombate }) {
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  return (
    <button
      type="button"
      disabled={accion.busy}
      className="min-h-11 rounded-control px-2 text-sm font-semibold text-[#f49a96] hover:bg-surface-2"
      onClick={async () => {
        if ((await accion.run(() => db.rpc('remove_participant', { p_participant: p.id }))).ok) await qc.invalidateQueries()
      }}
    >
      Sacar<span className="sr-only"> a {p.name} del combate</span>
    </button>
  )
}

function AgregarParticipante({ combate, participantes }: { combate: Combate; participantes: ParticipanteCombate[] }) {
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  const [abierto, setAbierto] = useState(false)
  const [elegido, setElegido] = useState('')
  const [iniciativa, setIniciativa] = useState('')
  const c = useCandidatos(abierto)
  const dentro = new Set(participantes.map((p) => p.character_id ?? p.npc_id))
  const opciones = [
    ...(c.data?.pjs ?? []).filter((p) => !dentro.has(p.id)).map((p) => ({ value: `pj:${p.id}`, label: p.name })),
    ...(c.data?.npcs ?? []).filter((n) => !dentro.has(n.id)).map((n) => ({ value: `npc:${n.id}`, label: `${n.name} (NPC)` })),
  ]
  return (
    <>
      <Button onClick={() => setAbierto(true)}>Agregar participante</Button>
      {abierto ? (
        <Dialog open onClose={() => setAbierto(false)} title="Agregar participante">
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              const [tipo, id] = elegido.split(':')
              const r = await accion.run(() =>
                db.rpc('add_participant', { p_combat: combate.id, p_character: tipo === 'pj' ? id : null, p_npc: tipo === 'npc' ? id : null, p_initiative: iniciativa === '' ? null : Math.trunc(Number(iniciativa)) }),
              )
              if (r.ok) {
                await qc.invalidateQueries()
                setAbierto(false)
                setElegido('')
              }
            }}
          >
            <FormError message={accion.error} />
            {opciones.length === 0 && !c.isPending ? <p className="m-0 text-text-muted">Ya están todos en el combate.</p> : null}
            <SelectField label="Quién" value={elegido} onChange={(e) => setElegido(e.target.value)} options={[{ value: '', label: 'Elige…' }, ...opciones]} />
            <TextField label="Iniciativa" hint="Opcional: si ya la tiró" type="number" inputMode="numeric" value={iniciativa} onChange={(e) => setIniciativa(e.target.value)} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setAbierto(false)}>Cancelar</Button>
              <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || !elegido}>
                Agregar
              </Button>
            </div>
          </form>
        </Dialog>
      ) : null}
    </>
  )
}

/** Terminar pregunta qué hacer con los efectos que siguen activos. */
function Terminar({ combate }: { combate: Combate }) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [abierto, setAbierto] = useState(false)
  const [quitar, setQuitar] = useState('si')
  return (
    <>
      <Button onClick={() => setAbierto(true)}>Terminar combate</Button>
      {abierto ? (
        <Dialog open onClose={() => setAbierto(false)} title="Terminar el combate">
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              const r = await accion.run(() => db.rpc('end_combat', { p_combat: combate.id, p_quitar_temporales: quitar === 'si' }))
              if (r.ok) {
                await qc.invalidateQueries()
                toast('Combate terminado.')
                setAbierto(false)
              }
            }}
          >
            <FormError message={accion.error} />
            <p className="m-0 text-text-soft">Los efectos que duran «hasta el fin del combate» se quitan siempre.</p>
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-1 font-semibold">¿Y los efectos por turnos que siguen activos?</legend>
              {[
                { v: 'si', t: 'Quitarlos' },
                { v: 'no', t: 'Dejarlos con los turnos que les quedan' },
              ].map((o) => (
                <label key={o.v} className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="quitar-efectos" value={o.v} checked={quitar === o.v} onChange={() => setQuitar(o.v)} className="size-5 accent-[#f0cb7e]" />
                  {o.t}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setAbierto(false)}>Cancelar</Button>
              <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy}>
                Terminar
              </Button>
            </div>
          </form>
        </Dialog>
      ) : null}
    </>
  )
}
