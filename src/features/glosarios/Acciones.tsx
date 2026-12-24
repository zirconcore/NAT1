import { formatoMoneda } from '@/domain/rules/moneda'
import { CampoMoneda } from '@/features/dinero/Dinero'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Habilidad, Item, Npc } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { formatoNumero } from '@/domain/rules/format'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { CheckboxField, FormError, SelectField, TextField } from '@/ui/form'
import { TierBadge } from '@/ui/misc'
import { Stepper } from '@/ui/Stepper'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import { useFilas } from './comun'
import { useGrupoCompleto } from './datos-mesa'

type Destino = { key: string; label: string; valor: { character_id: string } | { npc_id: string } }

function useDestinos(): Destino[] {
  const grupo = useGrupoCompleto()
  const npcs = useFilas<Npc>('npcs', { order: [['name', 'asc']] })
  return [
    ...(grupo.data ?? []).filter((d) => d.pj.status === 'approved').map((d) => ({ key: d.pj.id, label: d.pj.name, valor: { character_id: d.pj.id } })),
    ...(npcs.data ?? []).map((n) => ({ key: n.id, label: `${n.name} (NPC)`, valor: { npc_id: n.id } })),
  ]
}

function ElegirDestinos({ destinos, elegidos, onChange }: { destinos: Destino[]; elegidos: Set<string>; onChange: (s: Set<string>) => void }) {
  if (destinos.length === 0) return <p className="m-0 text-text-muted">No hay personajes aprobados ni NPC todavía.</p>
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1 font-semibold text-text-soft">Destinatarios</legend>
      <div className="flex flex-wrap gap-x-5">
        {destinos.map((d) => (
          <CheckboxField
            key={d.key}
            label={d.label}
            checked={elegidos.has(d.key)}
            onChange={(e) => {
              const s = new Set(elegidos)
              if (e.target.checked) s.add(d.key)
              else s.delete(d.key)
              onChange(s)
            }}
          />
        ))}
      </div>
    </fieldset>
  )
}

/** Entregar ítems (con cantidad) y habilidades a varios destinatarios de una vez (spec §10). */
export function Entregar({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  const { mesa, config } = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const destinos = useDestinos()
  const items = useFilas<Item>('items', { order: [['name', 'asc']] })
  const skills = useFilas<Habilidad>('skills', { order: [['name', 'asc']] })
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [cantidades, setCantidades] = useState<Record<string, number>>({})
  const [habilidades, setHabilidades] = useState<Set<string>>(new Set())
  const [busqueda, setBusqueda] = useState('')
  const [tier, setTier] = useState('')
  const [paso, setPaso] = useState<'elegir' | 'resumen'>('elegir')
  const { run, busy, error } = useAccion()
  const q = busqueda.trim().toLowerCase()
  const itemsVisibles = (items.data ?? []).filter((i) => (!tier || i.tier === tier) && (!q || i.name.toLowerCase().includes(q)))
  const skillsVisibles = (skills.data ?? []).filter((s) => !q || s.name.toLowerCase().includes(q))
  const elegidosItems = Object.entries(cantidades).filter(([, n]) => n > 0)
  const nombres = useMemo(() => new Map([...(items.data ?? []), ...(skills.data ?? [])].map((x) => [x.id, x.name])), [items.data, skills.data])
  const listo = elegidos.size > 0 && elegidosItems.length + habilidades.size > 0
  const reiniciar = () => {
    setElegidos(new Set())
    setCantidades({})
    setHabilidades(new Set())
    setPaso('elegir')
  }
  return (
    <Dialog open={abierto} onClose={cerrar} title="Entregar" wide>
      <FormError message={error} />
      {paso === 'elegir' ? (
        <div className="flex flex-col gap-4">
          <ElegirDestinos destinos={destinos} elegidos={elegidos} onChange={setElegidos} />
          <div className="flex flex-wrap items-end gap-3">
            <TextField className="min-w-48 flex-1" label="Buscar ítems y habilidades" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            <SelectField label="Tier" value={tier} onChange={(e) => setTier(e.target.value)} options={[{ value: '', label: 'Todos' }, ...(config?.tiers ?? []).map((t) => ({ value: t.key, label: t.name }))]} />
          </div>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 font-semibold text-bronce">Ítems</legend>
            {itemsVisibles.length === 0 ? <p className="m-0 text-sm text-text-muted">Sin ítems que coincidan.</p> : null}
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {itemsVisibles.map((i) => {
                const t = config?.tiers.find((x) => x.key === i.tier)
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-2">
                    {t ? <TierBadge name={t.name} color={t.color} /> : null}
                    <span className="min-w-0 flex-1 font-semibold">{i.name}</span>
                    <Stepper label={`Cantidad de ${i.name}`} value={cantidades[i.id] ?? 0} min={0} max={999} color="#e2b98c" onChange={(n) => setCantidades({ ...cantidades, [i.id]: n })} />
                  </li>
                )
              })}
            </ul>
          </fieldset>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1 font-semibold text-cian-ink">Habilidades</legend>
            <div className="flex flex-wrap gap-x-5">
              {skillsVisibles.map((s) => (
                <CheckboxField
                  key={s.id}
                  label={s.name}
                  checked={habilidades.has(s.id)}
                  onChange={(e) => {
                    const n = new Set(habilidades)
                    if (e.target.checked) n.add(s.id)
                    else n.delete(s.id)
                    setHabilidades(n)
                  }}
                />
              ))}
            </div>
          </fieldset>
          <div>
            <Button variant="primary" color={sectionColors.equipo} disabled={!listo} onClick={() => setPaso('resumen')}>
              Revisar entrega
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="rounded-control border border-line p-3">
            <p className="m-0 font-semibold">Para: {destinos.filter((d) => elegidos.has(d.key)).map((d) => d.label).join(', ')}</p>
            <ul className="m-0 mt-2 pl-5 text-text-soft">
              {elegidosItems.map(([id, n]) => (
                <li key={id}>
                  {nombres.get(id)} ×{n}
                </li>
              ))}
              {[...habilidades].map((id) => (
                <li key={id}>Habilidad: {nombres.get(id)}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setPaso('elegir')}>Volver</Button>
            <Button
              variant="primary"
              color={sectionColors.equipo}
              disabled={busy}
              onClick={async () => {
                const r = await run(() =>
                  db.rpc('grant', {
                    p_mesa: mesa.id,
                    p_recipients: destinos.filter((d) => elegidos.has(d.key)).map((d) => d.valor),
                    p_items: elegidosItems.map(([item_id, qty]) => ({ item_id, qty })),
                    p_skills: [...habilidades],
                  }),
                )
                if (r.ok) {
                  await qc.invalidateQueries()
                  toast('Entrega realizada.')
                  reiniciar()
                  cerrar()
                }
              }}
            >
              Confirmar entrega
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

/** Dar XP a varios personajes o NPC; avisa quién sube de nivel. */
export function DarXp({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  const { mesa } = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const destinos = useDestinos()
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [cantidad, setCantidad] = useState('')
  const [motivo, setMotivo] = useState('')
  const { run, busy, error } = useAccion()
  const n = Math.trunc(Number(cantidad))
  return (
    <Dialog open={abierto} onClose={cerrar} title="Dar XP">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() =>
            db.rpc<{ character_id: string; level: number; level_up: boolean }[]>('award_xp', {
              p_mesa: mesa.id,
              p_targets: destinos.filter((d) => elegidos.has(d.key)).map((d) => d.valor),
              p_amount: n,
              p_reason: motivo,
            }),
          )
          if (r.ok) {
            await qc.invalidateQueries()
            toast(`Entregaste ${formatoNumero(n)} XP.`)
            for (const s of r.value.filter((x) => x.level_up)) {
              toast(`¡${destinos.find((d) => d.key === s.character_id)?.label} subió a nivel ${s.level}!`, 'info')
            }
            setElegidos(new Set())
            setCantidad('')
            setMotivo('')
            cerrar()
          }
        }}
      >
        <FormError message={error} />
        <ElegirDestinos destinos={destinos} elegidos={elegidos} onChange={setElegidos} />
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <TextField label="Cantidad de XP" type="number" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          <TextField label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Derrotaron al dragón" />
        </div>
        <Button type="submit" variant="primary" color="#f0cb7e" disabled={busy || elegidos.size === 0 || !n}>
          Dar XP
        </Button>
      </form>
    </Dialog>
  )
}

/** Dar o quitar dinero a varios a la vez, como la XP (decisión 8). */
export function DarDinero({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  const { mesa, config } = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const destinos = useDestinos()
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [monto, setMonto] = useState(0)
  const [signo, setSigno] = useState('dar')
  const [motivo, setMotivo] = useState('')
  const [clave, setClave] = useState(0)
  const { run, busy, error } = useAccion()
  if (!config) return null
  return (
    <Dialog open={abierto} onClose={cerrar} title="Dar dinero">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() =>
            db.rpc('give_money', { p_mesa: mesa.id, p_targets: destinos.filter((d) => elegidos.has(d.key)).map((d) => d.valor), p_amount: signo === 'dar' ? monto : -monto, p_reason: motivo }),
          )
          if (r.ok) {
            await qc.invalidateQueries()
            toast(`${signo === 'dar' ? 'Diste' : 'Quitaste'} ${formatoMoneda(config, monto)}.`)
            setElegidos(new Set())
            setMonto(0)
            setMotivo('')
            setClave((k) => k + 1)
            cerrar()
          }
        }}
      >
        <FormError message={error} />
        <ElegirDestinos destinos={destinos} elegidos={elegidos} onChange={setElegidos} />
        <SelectField className="sm:max-w-xs" label="Qué hacer" value={signo} onChange={(e) => setSigno(e.target.value)} options={[{ value: 'dar', label: 'Dar dinero' }, { value: 'quitar', label: 'Quitar dinero' }]} />
        <CampoMoneda key={clave} config={config} label="Cantidad para cada uno" valor={monto} onChange={setMonto} />
        <TextField label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Recompensa del gremio" />
        <Button type="submit" variant="primary" color="#f0cb7e" disabled={busy || elegidos.size === 0 || monto <= 0}>
          Guardar
        </Button>
      </form>
    </Dialog>
  )
}
