import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useDb } from '@/app/backend-context'
import type { Evolucion, Habilidad } from '@/data/api'
import type { EfectoSpec } from '@/domain/rules/efectos'
import { arbolEvoluciones, formaCiclo } from '@/domain/rules/habilidades'
import { EditorEfectos } from '@/features/efectos/EditorEfecto'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { MultiCombobox } from '@/ui/Combobox'
import { SelectField, TextArea, TextField } from '@/ui/form'
import { Badge, EmptyState, PageHeader } from '@/ui/misc'
import { sectionColors } from '@/ui/tokens'
import { AccionesFormulario, GlosarioPagina, useEnvio, useFilas, useMutar, type FormProps } from './comun'

const COLOR = sectionColors.habilidades
export const DADOS = [4, 6, 8, 10, 12, 20, 100] as const
export const NOMBRE_OBJETIVO: Record<Habilidad['target_mode'], string> = {
  self: 'A uno mismo',
  one: 'A otro personaje o NPC',
  many: 'A varios',
  group: 'A todo un grupo',
}

export function costoTexto(h: Pick<Habilidad, 'cost_amount' | 'cost_resource' | 'cost_note'>, recursos: { key: string; name: string }[]): string {
  const partes: string[] = []
  if (h.cost_amount !== null && h.cost_amount !== undefined) {
    const r = recursos.find((x) => x.key === h.cost_resource)?.name ?? (h.cost_resource === 'otro' ? '' : h.cost_resource ?? '')
    partes.push(`${h.cost_amount}${r ? ` de ${r}` : ''}`)
  }
  if (h.cost_note) partes.push(h.cost_note)
  return partes.join(' · ') || 'Sin costo'
}

export function useEvoluciones() {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['skill_evolutions', mesa.id],
    meta: { tables: ['skill_evolutions'] },
    queryFn: () => db.select<Evolucion>('skill_evolutions', { eq: { mesa_id: mesa.id } }),
  })
}

type Fila = { from: string; to: string; effects: EfectoSpec[] }

/** Formulario de habilidad (objetivo 24): tipo, costo, activación, a quién afecta, efectos y evoluciones. */
function Formulario({ inicial, cerrar, nombreInicial }: FormProps<Habilidad>) {
  const { mesa, config } = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const m = useMutar('skills')
  const { enviar, busy, error } = useEnvio(cerrar)
  const todas = useFilas<Habilidad>('skills', { order: [['name', 'asc']] })
  const evoluciones = useEvoluciones()
  const [v, setV] = useState({
    name: inicial?.name ?? nombreInicial ?? '',
    description: inicial?.description ?? '',
    kind: inicial?.kind ?? 'activa',
    cost_amount: inicial?.cost_amount?.toString() ?? '',
    cost_resource: inicial?.cost_resource ?? '',
    cost_note: inicial?.cost_note ?? '',
    activation_die: String(inicial?.activation_die ?? 20),
    activation_min: String(inicial?.activation_min ?? 10),
    target_mode: inicial?.target_mode ?? 'self',
    effects: inicial?.effects ?? ([] as EfectoSpec[]),
    outcomes: (inicial?.outcomes ?? []).map((o) => ({ from: String(o.from), to: String(o.to), effects: o.effects })) as Fila[],
  })
  const [origenes, setOrigenes] = useState<string[] | null>(null)
  const actuales = (evoluciones.data ?? []).filter((e) => e.to_skill === inicial?.id).map((e) => e.from_skill)
  const elegidos = origenes ?? actuales
  const recursos = config?.resources ?? []
  const activa = v.kind === 'activa'
  const ciclo = inicial ? elegidos.find((o) => formaCiclo((evoluciones.data ?? []).filter((e) => e.to_skill !== inicial.id), o, inicial.id)) : undefined
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const fila = {
          name: v.name.trim(),
          description: v.description,
          kind: v.kind,
          cost_amount: v.cost_amount === '' ? null : Math.trunc(Number(v.cost_amount)),
          cost_resource: v.cost_resource || null,
          cost_note: v.cost_note,
          activation_die: Number(v.activation_die),
          activation_min: Math.max(1, Math.trunc(Number(v.activation_min) || 1)),
          target_mode: activa ? v.target_mode : 'self',
          effects: v.effects,
          outcomes: activa
            ? v.outcomes
                .filter((o) => o.from !== '')
                .map((o) => ({ from: Math.trunc(Number(o.from)), to: Math.trunc(Number(o.to || o.from)), effects: o.effects }))
            : [],
        }
        void enviar(async () => {
          const s = inicial ? await m.actualizar<Habilidad>(inicial.id, fila) : await m.insertar<Habilidad>({ ...fila, mesa_id: mesa.id })
          if (origenes) {
            const antes = new Set(actuales)
            for (const o of antes) if (!origenes.includes(o)) await db.remove('skill_evolutions', { from_skill: o, to_skill: s.id })
            for (const o of origenes) if (!antes.has(o)) await db.insert('skill_evolutions', { mesa_id: mesa.id, from_skill: o, to_skill: s.id })
            await qc.invalidateQueries({ queryKey: ['skill_evolutions', mesa.id] })
          }
        })
      }}
    >
      <TextField label="Nombre" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={80} />
      <TextArea label="Descripción" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      <SelectField
        className="sm:max-w-sm"
        label="Tipo"
        value={v.kind}
        onChange={(e) => setV({ ...v, kind: e.target.value as Habilidad['kind'] })}
        options={[
          { value: 'activa', label: 'Activa: se usa con el botón' },
          { value: 'pasiva', label: 'Pasiva: siempre encendida' },
        ]}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Costo" type="number" inputMode="numeric" value={v.cost_amount} onChange={(e) => setV({ ...v, cost_amount: e.target.value })} />
        <SelectField
          label="Recurso del costo"
          value={v.cost_resource}
          onChange={(e) => setV({ ...v, cost_resource: e.target.value })}
          options={[{ value: '', label: '—' }, ...recursos.map((r) => ({ value: r.key, label: r.name })), { value: 'otro', label: 'Otro' }]}
        />
        <TextField label="Nota del costo" value={v.cost_note} onChange={(e) => setV({ ...v, cost_note: e.target.value })} placeholder="1 vez por día" />
      </div>
      {activa ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label="Dado de activación" value={v.activation_die} onChange={(e) => setV({ ...v, activation_die: e.target.value })} options={DADOS.map((d) => ({ value: String(d), label: `d${d}` }))} />
          <TextField label="Mínimo para activarla" hint="Se suma el bono al dado" type="number" inputMode="numeric" min={1} value={v.activation_min} onChange={(e) => setV({ ...v, activation_min: e.target.value })} />
          <SelectField label="A quién afecta" value={v.target_mode} onChange={(e) => setV({ ...v, target_mode: e.target.value as Habilidad['target_mode'] })} options={Object.entries(NOMBRE_OBJETIVO).map(([value, label]) => ({ value, label }))} />
        </div>
      ) : null}
      {config ? (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1 font-semibold text-text-soft">{activa ? 'Efectos (si la tabla de resultados no dice otra cosa)' : 'Efectos (una pasiva suma sus buffos sin duración a la hoja)'}</legend>
          <EditorEfectos config={config} valor={v.effects} onChange={(effects) => setV((x) => ({ ...x, effects }))} />
        </fieldset>
      ) : null}
      {activa && config ? (
        <fieldset className="m-0 flex flex-col gap-3 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold text-text-soft">Efectos según el resultado (opcional)</legend>
          {v.outcomes.map((o, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-control border border-line p-2">
              <div className="flex flex-wrap items-end gap-2">
                <TextField className="w-28" label={`Desde (fila ${i + 1})`} type="number" inputMode="numeric" value={o.from} onChange={(e) => setV({ ...v, outcomes: v.outcomes.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)) })} />
                <TextField className="w-28" label="Hasta" hint="Vacío: un solo valor" type="number" inputMode="numeric" value={o.to} onChange={(e) => setV({ ...v, outcomes: v.outcomes.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)) })} />
                <button type="button" className="min-h-11 rounded-control px-3 text-sm font-semibold text-[#f49a96]" onClick={() => setV({ ...v, outcomes: v.outcomes.filter((_, j) => j !== i) })}>
                  Quitar fila {i + 1}
                </button>
              </div>
              <EditorEfectos config={config} nombre={`Efecto de la fila ${i + 1}`} valor={o.effects} onChange={(effects) => setV((x) => ({ ...x, outcomes: x.outcomes.map((y, j) => (j === i ? { ...y, effects } : y)) }))} />
            </div>
          ))}
          <div>
            <Button onClick={() => setV({ ...v, outcomes: [...v.outcomes, { from: String(Number(v.outcomes.at(-1)?.to ?? Number(v.activation_min) - 1) + 1), to: '', effects: [] }] })}>Agregar fila</Button>
          </div>
        </fieldset>
      ) : null}
      <MultiCombobox
        label="Evoluciona de"
        values={elegidos}
        onChange={setOrigenes}
        options={(todas.data ?? []).filter((h) => h.id !== inicial?.id).map((h) => ({ value: h.id, label: h.name }))}
        error={ciclo ? 'Esa combinación formaría un ciclo de evoluciones.' : undefined}
      />
      <AccionesFormulario busy={busy || Boolean(ciclo)} error={error} color={COLOR} que={inicial?.name ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'Habilidad borrada.')} />
    </form>
  )
}

/** Vista de árbol (objetivo 25): de las básicas a sus evoluciones. */
function Arbol({ skills }: { skills: Habilidad[] }) {
  const evoluciones = useEvoluciones()
  const arbol = arbolEvoluciones(skills, evoluciones.data ?? [])
  const rama = (s: Habilidad, camino: string[]): React.ReactNode => {
    const hijos = arbol.hijos(s.id).filter((h) => !camino.includes(h.id))
    return (
      <li key={`${camino.join('/')}/${s.id}`} className="my-1">
        <span className="inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-surface px-3 font-semibold" style={{ borderLeft: `3px solid ${COLOR}` }}>
          {s.name}
          {s.kind === 'pasiva' ? <Badge>Pasiva</Badge> : null}
        </span>
        {hijos.length > 0 ? <ul className="m-0 ml-5 list-none border-l border-line pl-4">{hijos.map((h) => rama(h, [...camino, s.id]))}</ul> : null}
      </li>
    )
  }
  if (arbol.raices.length === 0) return <EmptyState title="Sin evoluciones todavía" body="En el formulario de una habilidad, usa «Evoluciona de» para armar las ramas." />
  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 list-none p-0" aria-label="Árbol de habilidades">
        {arbol.raices.map((r) => rama(r, []))}
      </ul>
      {arbol.sueltas.length > 0 ? <p className="m-0 text-sm text-text-muted">Sin evoluciones: {arbol.sueltas.map((s) => s.name).join(', ')}.</p> : null}
    </div>
  )
}

export function GlosarioHabilidades() {
  const { config } = useMesa()
  const q = useFilas<Habilidad>('skills', { order: [['name', 'asc']] })
  const [vista, setVista] = useState<'lista' | 'arbol'>('lista')
  const pestanas = (
    <div role="tablist" aria-label="Vista" className="mb-4 flex gap-1">
      {(['lista', 'arbol'] as const).map((x) => (
        <button
          key={x}
          type="button"
          role="tab"
          aria-selected={vista === x}
          onClick={() => setVista(x)}
          className={`min-h-11 rounded-control px-4 font-semibold ${vista === x ? 'bg-[#86d6e4] text-[#151315]' : 'border border-line text-text-muted hover:text-text'}`}
        >
          {x === 'lista' ? 'Lista' : 'Árbol'}
        </button>
      ))}
    </div>
  )
  if (vista === 'arbol')
    return (
      <>
        <PageHeader title="Habilidades" color={COLOR} subtitle="Las ramas van de las habilidades básicas a sus evoluciones." />
        {pestanas}
        <Arbol skills={q.data ?? []} />
      </>
    )
  return (
    <>
      <GlosarioPagina
        titulo="Habilidades"
        subtitulo="Busca una o créala. Activas con dado de activación, o pasivas siempre encendidas."
        color={COLOR}
        icono="habilidades"
        filas={q.data}
        cargando={q.isPending}
        error={q.error}
        buscarEn={(h) => `${h.name} ${h.description}`}
        textoNuevo="Crear habilidad"
        vacio={{ titulo: 'Sin habilidades todavía', cuerpo: 'Crea la primera para poder entregarla.' }}
        Formulario={Formulario}
        crearDesdeBusqueda
        arriba={pestanas}
        renderItem={(h) => (
          <>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <Badge color={h.kind === 'pasiva' ? '#c9b2f5' : COLOR}>{h.kind === 'pasiva' ? 'Pasiva' : `Activa · d${h.activation_die} ≥ ${h.activation_min}`}</Badge>
              <span className="font-semibold text-cian-ink">{costoTexto(h, config?.resources ?? [])}</span>
            </span>
            {h.description ? <span className="line-clamp-2 text-sm text-text-muted">{h.description}</span> : null}
          </>
        )}
      />
    </>
  )
}
