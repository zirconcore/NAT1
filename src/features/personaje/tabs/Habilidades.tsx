import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import { formatoBono } from '@/domain/rules/format'
import { costoTexto } from '@/features/glosarios/Habilidades'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { Badge, EmptyState } from '@/ui/misc'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Habilidad, HabilidadPj, MiembroGrupo, Npc } from '@/data/api'
import { describirEfecto, parseDados, tiradasNecesarias } from '@/domain/rules/efectos'
import { efectosPorResultado } from '@/domain/rules/habilidades'
import { CampoTirada } from '@/features/efectos/EditorEfecto'
import { NOMBRE_OBJETIVO, useEvoluciones } from '@/features/glosarios/Habilidades'
import { useMesa } from '@/features/mesa/contexto'
import { MultiCombobox } from '@/ui/Combobox'
import { SelectField } from '@/ui/form'
import { Icon } from '@/ui/Icon'
import type { TabProps } from '../Hoja'

const COLOR = sectionColors.habilidades

function Mejorar({ cs, nombre, cerrar, refrescar }: { cs: HabilidadPj; nombre: string; cerrar: () => void; refrescar: () => Promise<void> }) {
  const db = useDb()
  const [bono, setBono] = useState(String(cs.dice_bonus + 1))
  const [texto, setTexto] = useState(cs.enchantment)
  const { run, busy, error } = useAccion()
  return (
    <Dialog open onClose={cerrar} title={`Mejorar ${nombre}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => db.rpc('improve_skill', { p_character_skill: cs.id, p_dice_bonus: Math.trunc(Number(bono)), p_description: texto }))
          if (r.ok) {
            await refrescar()
            cerrar()
          }
        }}
      >
        <FormError message={error} />
        <TextField label="Bono al dado" type="number" inputMode="numeric" value={bono} onChange={(e) => setBono(e.target.value)} />
        <TextField label="Encantamiento o mejora" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Button type="submit" variant="primary" color={COLOR} disabled={busy}>
          Aplicar mejora
        </Button>
      </form>
    </Dialog>
  )
}

type Resultado = { natural: number; total: number; activated: boolean; twenty: boolean }

/**
 * «Usar habilidad» paso a paso (objetivo 27): a quién afecta, la tirada de activación (física o
 * virtual), las tiradas de los efectos y confirmar. El costo se cobra aunque no se active.
 */
function UsarHabilidad({ cs, s, cerrar, refrescar, config }: { cs: HabilidadPj; s: Habilidad; cerrar: () => void; refrescar: () => Promise<void>; config: TabProps['config'] }) {
  const db = useDb()
  const ctx = useMesa()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [destinos, setDestinos] = useState<string[]>([])
  const [tirada, setTirada] = useState('')
  const [virtual, setVirtual] = useState(false)
  const [tiradas, setTiradas] = useState<Record<string, string>>({})
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const grupo = useQuery({
    queryKey: ['characters', ctx.mesa.id, 'party'],
    enabled: s.target_mode !== 'self',
    queryFn: () => db.rpc<MiembroGrupo[]>('party', { p_mesa: ctx.mesa.id }),
  })
  const npcs = useQuery({
    queryKey: ['npcs', ctx.mesa.id, 'usar'],
    enabled: s.target_mode !== 'self' && ctx.rol === 'master',
    queryFn: () => db.select<Npc>('npcs', { eq: { mesa_id: ctx.mesa.id } }),
  })
  const opciones = [
    ...(grupo.data ?? []).filter((m) => m.status === 'approved').map((m) => ({ value: m.id, label: m.name })),
    ...(npcs.data ?? []).map((n) => ({ value: `npc:${n.id}`, label: n.name, hint: 'NPC' })),
  ]
  const total = tirada === '' ? null : Math.trunc(Number(tirada)) + cs.dice_bonus
  const previsto = !virtual && total !== null ? efectosPorResultado(s, total) : null
  const necesarias = previsto ? previsto.efectos.flatMap((e, i) => tiradasNecesarias(e).map((t) => ({ ...t, i }))) : []
  const tiradaValida = virtual || (tirada !== '' && Number(tirada) >= 1 && Number(tirada) <= s.activation_die)
  const faltanDestinos = s.target_mode !== 'self' && (destinos.length === 0 || (s.target_mode === 'one' && destinos.length !== 1))
  const faltanTiradas = necesarias.some((t) => !/^-?\d+$/.test(tiradas[`${t.i}.${t.campo}`] ?? ''))
  const costo = s.cost_amount && s.cost_resource ? `${s.cost_amount} de ${config.resources.find((r) => r.key === s.cost_resource)?.name ?? s.cost_resource}` : null
  if (resultado)
    return (
      <Dialog open onClose={cerrar} title={`Usar ${s.name}`}>
        <div className="flex flex-col gap-3" role="status">
          <p className="m-0 font-display text-2xl">
            Sacaste {resultado.natural}
            {cs.dice_bonus ? ` + ${cs.dice_bonus} = ${resultado.total}` : ''}
          </p>
          <p className="m-0 text-lg font-semibold" style={{ color: resultado.activated ? '#86dcc0' : '#f49a96' }}>
            {resultado.activated ? '¡Se activó!' : `No llegó al mínimo (${s.activation_min}): no se activa${costo ? `, pero el costo (${costo}) se cobra igual` : ''}.`}
          </p>
          {resultado.twenty ? <p className="m-0 text-ambar-ink">¡20 natural! Se sumó al contador de veintes.</p> : null}
          <div className="flex justify-end">
            <Button variant="primary" color={COLOR} onClick={cerrar}>
              Listo
            </Button>
          </div>
        </div>
      </Dialog>
    )
  return (
    <Dialog open onClose={cerrar} title={`Usar ${s.name}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const p_targets = destinos.map((d) => (d.startsWith('npc:') ? { npc_id: d.slice(4) } : { character_id: d }))
          const p_tiradas = (previsto?.efectos ?? []).map((_, i) => Object.fromEntries(necesarias.filter((t) => t.i === i).map((t) => [t.campo, Math.trunc(Number(tiradas[`${t.i}.${t.campo}`]))])))
          const r = await accion.run(() => db.rpc<Resultado>('use_skill', { p_character_skill: cs.id, p_roll: virtual ? null : Math.trunc(Number(tirada)), p_virtual: virtual, p_targets, p_tiradas }))
          if (r.ok) {
            await refrescar()
            await qc.invalidateQueries({ queryKey: ['effects'] })
            setResultado(r.value)
            toast(r.value.activated ? `${s.name} se activó.` : `${s.name} no se activó.`)
          }
        }}
      >
        <FormError message={accion.error} />
        <p className="m-0 text-text-soft">
          d{s.activation_die} {cs.dice_bonus ? `${formatoBono(cs.dice_bonus)} ` : ''}· mínimo {s.activation_min}
          {costo ? ` · cuesta ${costo} (se cobra aunque no se active)` : ''}
        </p>
        {s.target_mode !== 'self' ? (
          <section aria-label="Paso 1: a quién afecta">
            <p className="m-0 mb-1 font-semibold">1. {NOMBRE_OBJETIVO[s.target_mode]}</p>
            <MultiCombobox label="A quién" options={opciones} values={destinos} onChange={(x) => setDestinos(s.target_mode === 'one' ? x.slice(-1) : x)} />
          </section>
        ) : null}
        <section aria-label="Paso 2: tirada de activación" className="flex flex-col gap-2">
          <p className="m-0 font-semibold">{s.target_mode !== 'self' ? '2.' : '1.'} Tirada de activación</p>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5" checked={virtual} onChange={(e) => setVirtual(e.target.checked)} />
            <Icon name="dado" size={18} /> Usar el dado virtual (tira el servidor, también los efectos)
          </label>
          {!virtual ? (
            <TextField className="w-40" label={`Lo que salió en el d${s.activation_die}`} type="number" inputMode="numeric" min={1} max={s.activation_die} value={tirada} onChange={(e) => setTirada(e.target.value)} />
          ) : null}
          {previsto ? (
            <p className="m-0 text-sm" aria-live="polite" style={{ color: previsto.activa ? '#86dcc0' : '#f49a96' }}>
              Total {total}: {previsto.activa ? (previsto.efectos.length ? previsto.efectos.map((x) => describirEfecto(config, x)).join(' · ') : 'se activa sin efectos') : 'no llega al mínimo'}
            </p>
          ) : null}
        </section>
        {necesarias.length > 0 ? (
          <section aria-label="Paso 3: tiradas de los efectos" className="flex flex-col gap-2">
            <p className="m-0 font-semibold">Tiradas de los efectos</p>
            {necesarias.map((t) =>
              parseDados(t.dice) ? (
                <CampoTirada key={`${t.i}.${t.campo}`} dice={t.dice} motivo={s.name} valor={tiradas[`${t.i}.${t.campo}`] ?? ''} onChange={(v) => setTiradas({ ...tiradas, [`${t.i}.${t.campo}`]: v })} />
              ) : null,
            )}
          </section>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || !tiradaValida || faltanDestinos || faltanTiradas}>
            Confirmar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** El máster elige entre las evoluciones de la habilidad (objetivo 25). */
function Evolucionar({ cs, s, skills, cerrar, refrescar }: { cs: HabilidadPj; s: Habilidad; skills: readonly Habilidad[]; cerrar: () => void; refrescar: () => Promise<void> }) {
  const db = useDb()
  const accion = useAccion()
  const evoluciones = useEvoluciones()
  const todas = useQuery({ queryKey: ['skills', s.mesa_id, 'todas'], queryFn: () => db.select<Habilidad>('skills', { eq: { mesa_id: s.mesa_id } }) })
  const opciones = (evoluciones.data ?? []).filter((e) => e.from_skill === s.id).map((e) => (todas.data ?? skills).find((x) => x.id === e.to_skill)).filter((x): x is Habilidad => Boolean(x))
  const [destino, setDestino] = useState('')
  return (
    <Dialog open onClose={cerrar} title={`Evolucionar ${s.name}`}>
      <div className="flex flex-col gap-3">
        <FormError message={accion.error} />
        {opciones.length === 0 ? (
          <p className="m-0 text-text-muted">Esta habilidad no tiene evoluciones. Agrégalas en el glosario con «Evoluciona de».</p>
        ) : (
          <SelectField label="Evoluciona a" value={destino} onChange={(e) => setDestino(e.target.value)} options={[{ value: '', label: 'Elige…' }, ...opciones.map((o) => ({ value: o.id, label: o.name }))]} />
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button
            variant="primary"
            color={COLOR}
            disabled={!destino || accion.busy}
            onClick={async () => {
              const r = await accion.run(() => db.rpc('evolve_skill', { p_character_skill: cs.id, p_to: destino }))
              if (r.ok) {
                await refrescar()
                cerrar()
              }
            }}
          >
            Evolucionar
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

export function TabHabilidades({ f, config, esMaster, refrescar }: TabProps) {
  const db = useDb()
  const ctx = useMesa()
  const { toast } = useToast()
  const { run, busy, error } = useAccion()
  const [mejorando, setMejorando] = useState<{ cs: HabilidadPj; nombre: string } | null>(null)
  const [usando, setUsando] = useState<{ cs: HabilidadPj; s: Habilidad } | null>(null)
  const [evolucionando, setEvolucionando] = useState<{ cs: HabilidadPj; s: Habilidad } | null>(null)
  const necesarios = config.modules.skillImprovement.enabled ? config.modules.skillImprovement.twentiesNeeded : null
  const skill = (id: string) => f.skills.find((s) => s.id === id)
  const propias = new Set(f.habilidades.map((h) => h.skill_id))
  const equipados = new Set(f.holdings.filter((h) => h.location === 'equipado').map((h) => h.item_id))
  const porEquipo = f.itemSkills.filter((x) => equipados.has(x.item_id) && !propias.has(x.skill_id))
  const puedeJugar = esMaster || (f.pj.user_id === ctx.userId && f.pj.status === 'approved')
  const veinte = async (h: HabilidadPj, delta: 1 | -1, nombre: string) => {
    const r = await run(() => db.rpc<number>('adjust_twenty', { p_character_skill: h.id, p_delta: delta }))
    if (r.ok) {
      await refrescar()
      if (delta === 1 && r.value === necesarios) toast(`${nombre} está lista para mejorar. Avisamos al máster.`, 'info')
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      {f.habilidades.length === 0 && porEquipo.length === 0 ? <EmptyState title="Sin habilidades" body="El máster te las entrega, o llegan con un ítem equipado." /> : null}
      <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2" aria-label="Habilidades">
        {f.habilidades.map((h) => {
          const s = skill(h.skill_id)
          const lista = necesarios !== null && h.twenties >= necesarios
          return (
            <li key={h.id} className="flex flex-col gap-2 rounded-card border border-line bg-surface-1 p-4" style={{ borderLeft: `3px solid ${COLOR}` }} data-habilidad={s?.name}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="m-0 font-display text-lg font-semibold">{s?.name ?? 'Habilidad'}</h3>
                {s?.kind === 'pasiva' ? <Badge color="#c9b2f5">Pasiva</Badge> : s ? <Badge color={COLOR}>d{s.activation_die} ≥ {s.activation_min}</Badge> : null}
                {h.dice_bonus ? <Badge color={COLOR}>{formatoBono(h.dice_bonus)} al dado</Badge> : null}
                {lista ? <Badge color="#86dcc0">Lista para mejorar</Badge> : null}
              </div>
              {s ? <p className="m-0 text-sm font-semibold text-cian-ink">{costoTexto(s, config.resources)}</p> : null}
              {s?.description ? <p className="m-0 whitespace-pre-wrap text-sm text-text-soft">{s.description}</p> : null}
              {s && s.effects.length > 0 ? <p className="m-0 text-sm text-text-soft">{s.effects.map((e) => describirEfecto(config, e)).join(' · ')}</p> : null}
              {h.enchantment ? <p className="m-0 text-sm text-ambar-ink">Mejora: {h.enchantment}</p> : null}
              <div className="flex flex-wrap items-center gap-2">
                {s?.kind === 'activa' && puedeJugar ? (
                  <Button variant="primary" color={COLOR} disabled={busy || ctx.cerrada} onClick={() => setUsando({ cs: h, s })}>
                    Usar<span className="sr-only"> {s.name}</span>
                  </Button>
                ) : null}
                {necesarios !== null ? (
                  <>
                    <span className="text-sm text-text-muted tabular" aria-live="polite">
                      Veintes: {h.twenties} / {necesarios}
                    </span>
                    {puedeJugar ? (
                      <>
                        <button type="button" disabled={busy || h.twenties === 0} className="inline-flex size-11 items-center justify-center rounded-control border border-line font-bold disabled:opacity-40" onClick={() => void veinte(h, -1, s?.name ?? '')}>
                          <span aria-hidden="true">−</span>
                          <span className="sr-only">Restar un veinte en {s?.name}</span>
                        </button>
                        <button type="button" disabled={busy} className="inline-flex size-11 items-center justify-center rounded-control border border-line font-bold" onClick={() => void veinte(h, 1, s?.name ?? '')}>
                          <span aria-hidden="true">+</span>
                          <span className="sr-only">Sumar un veinte en {s?.name}</span>
                        </button>
                      </>
                    ) : null}
                    {esMaster ? <Button onClick={() => setMejorando({ cs: h, nombre: s?.name ?? '' })}>Mejorar</Button> : null}
                  </>
                ) : null}
                {esMaster && s ? <Button onClick={() => setEvolucionando({ cs: h, s })}>Evolucionar<span className="sr-only"> {s.name}</span></Button> : null}
              </div>
              {esMaster ? (
                <button
                  type="button"
                  className="self-start min-h-11 text-sm font-semibold text-[#f49a96]"
                  onClick={async () => {
                    const r = await run(() => db.remove('character_skills', { id: h.id }))
                    if (r.ok) await refrescar()
                  }}
                >
                  Quitar habilidad<span className="sr-only"> {s?.name}</span>
                </button>
              ) : null}
            </li>
          )
        })}
        {porEquipo.map((x) => {
          const s = skill(x.skill_id)
          const item = f.items.find((i) => i.id === x.item_id)
          return (
            <li key={`${x.item_id}-${x.skill_id}`} className="flex flex-col gap-2 rounded-card border border-dashed border-line bg-surface-1 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="m-0 font-display text-lg font-semibold">{s?.name}</h3>
                <Badge color={sectionColors.equipo}>Por equipo · {item?.name}</Badge>
              </div>
              {s?.description ? <p className="m-0 text-sm text-text-soft">{s.description}</p> : null}
            </li>
          )
        })}
      </ul>
      {mejorando ? <Mejorar cs={mejorando.cs} nombre={mejorando.nombre} cerrar={() => setMejorando(null)} refrescar={refrescar} /> : null}
      {usando ? <UsarHabilidad cs={usando.cs} s={usando.s} config={config} cerrar={() => setUsando(null)} refrescar={refrescar} /> : null}
      {evolucionando ? <Evolucionar cs={evolucionando.cs} s={evolucionando.s} skills={f.skills} cerrar={() => setEvolucionando(null)} refrescar={refrescar} /> : null}
    </div>
  )
}
