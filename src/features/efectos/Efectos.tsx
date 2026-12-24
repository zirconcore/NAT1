import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Npc, Personaje } from '@/data/api'
import type { TemplateConfig } from '@/domain/rules/config'
import { etiquetaEfecto, resolverEfecto, tiradasNecesarias, type EfectoActivo, type EfectoSpec } from '@/domain/rules/efectos'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { MultiCombobox } from '@/ui/Combobox'
import { Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { Icon } from '@/ui/Icon'
import { useToast } from '@/ui/Toast'
import { CampoTirada, EditorEfecto, efectoNuevo } from './EditorEfecto'

export type Destino = { character_id: string | null; npc_id: string | null; nombre: string }

/** Efectos activos de un personaje o NPC. El jugador ve los suyos; la base filtra por permiso. */
export function useEfectos(destino: { character_id?: string | null; npc_id?: string | null }) {
  const db = useDb()
  const { mesa } = useMesa()
  const eq = destino.character_id ? { character_id: destino.character_id } : { npc_id: destino.npc_id ?? '' }
  return useQuery({
    queryKey: ['effects', mesa.id, eq],
    meta: { tables: ['effects'] },
    queryFn: () => db.select<EfectoActivo>('effects', { eq, order: [['created_at', 'asc']] }),
  })
}

/** Franja «Efectos activos» (objetivo 17): «FUE +2 · 2 turnos · por Furia». El máster los puede quitar. */
export function EfectosActivos({ config, destino, esMaster }: { config: TemplateConfig; destino: Destino; esMaster: boolean }) {
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  const q = useEfectos(destino)
  const [aplicar, setAplicar] = useState(false)
  const lista = q.data ?? []
  return (
    <section aria-labelledby={`efectos-${destino.character_id ?? destino.npc_id}`} className="rounded-card border border-line bg-surface p-3" data-efectos>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 id={`efectos-${destino.character_id ?? destino.npc_id}`} className="m-0 font-display text-base font-semibold">
          Efectos activos
        </h2>
        {esMaster ? (
          <span className="ml-auto">
            <Button onClick={() => setAplicar(true)}>Aplicar efecto</Button>
          </span>
        ) : null}
      </div>
      <FormError message={accion.error} />
      {lista.length === 0 ? <p className="m-0 text-sm text-text-muted">{q.isPending ? 'Cargando…' : 'Sin efectos activos.'}</p> : null}
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {lista.map((e) => {
          const estado = e.target.startsWith('condition:') ? config.conditions.find((c) => `condition:${c.key}` === e.target) : null
          const color = estado?.color ?? (e.amount < 0 ? '#f49a96' : '#86dcc0')
          const texto = etiquetaEfecto(config, e)
          return (
            <li key={e.id} className="inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm font-semibold" style={{ borderColor: color, color }} title={estado?.description}>
              {texto}
              {esMaster ? (
                <button
                  type="button"
                  disabled={accion.busy}
                  className="-mr-2 inline-flex size-9 items-center justify-center rounded-full hover:bg-surface-2"
                  onClick={async () => {
                    const r = await accion.run(() => db.rpc('remove_effect', { p_effect: e.id }))
                    if (r.ok) await qc.invalidateQueries()
                  }}
                >
                  <span aria-hidden="true">×</span>
                  <span className="sr-only">Quitar {texto}</span>
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {aplicar ? <AplicarEfecto config={config} destinos={[destino]} cerrar={() => setAplicar(false)} /> : null}
    </section>
  )
}

/**
 * Diálogo «Aplicar efecto» del máster, en la hoja y en el Panel (objetivo 19). Si el efecto usa
 * un dado se pide lo que salió (o se tira el dado virtual) antes de aplicarlo.
 */
export function AplicarEfecto({ config, destinos, cerrar, elegir }: { config: TemplateConfig; destinos: Destino[]; cerrar: () => void; elegir?: boolean }) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [spec, setSpec] = useState<EfectoSpec>(() => efectoNuevo(config, 'buff'))
  const [origen, setOrigen] = useState('Máster')
  const [elegidos, setElegidos] = useState<string[]>(() => (elegir ? [] : destinos.map(clave)))
  const [tiradas, setTiradas] = useState<Record<string, string>>({})
  const necesarias = tiradasNecesarias(spec)
  const faltan = necesarias.some((t) => !/^-?\d+$/.test(tiradas[t.campo] ?? ''))
  return (
    <Dialog open onClose={cerrar} title={elegir ? 'Aplicar efecto' : `Aplicar efecto a ${destinos[0]?.nombre ?? ''}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const resuelto = resolverEfecto(spec, Object.fromEntries(necesarias.map((t) => [t.campo, Math.trunc(Number(tiradas[t.campo]))])))
          const elegidosD = destinos.filter((d) => elegidos.includes(clave(d)))
          const r = await accion.run(async () => {
            for (const d of elegidosD) await db.rpc('apply_effect', { p_character: d.character_id, p_npc: d.npc_id, p_spec: resuelto, p_label: origen })
          })
          if (r.ok) {
            await qc.invalidateQueries()
            toast(elegidosD.length === 1 ? `Efecto aplicado a ${elegidosD[0]?.nombre}.` : `Efecto aplicado a ${elegidosD.length}.`)
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        {elegir ? (
          <MultiCombobox label="A quién" options={destinos.map((d) => ({ value: clave(d), label: d.nombre, hint: d.npc_id ? 'NPC' : undefined }))} values={elegidos} onChange={setElegidos} />
        ) : null}
        <EditorEfecto config={config} valor={spec} onChange={(s) => {
          setSpec(s)
          setTiradas({})
        }} />
        {necesarias.map((t) => (
          <CampoTirada key={t.campo} dice={t.dice} motivo={`Efecto: ${origen}`} valor={tiradas[t.campo] ?? ''} onChange={(v) => setTiradas({ ...tiradas, [t.campo]: v })} />
        ))}
        <TextField className="sm:max-w-sm" label="Origen" hint="Aparece en la etiqueta: «por …»" maxLength={80} value={origen} onChange={(e) => setOrigen(e.target.value)} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={accion.busy || elegidos.length === 0 || faltan}>
            <Icon name="estrella" size={18} />
            Aplicar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

const clave = (d: Destino) => d.character_id ?? `npc:${d.npc_id}`

/** Personajes en juego y NPC de la mesa como destinos de un efecto. */
export function destinosDeMesa(pjs: readonly Personaje[], npcs: readonly Npc[]): Destino[] {
  return [
    ...pjs.filter((p) => p.status === 'approved' && !p.archived_at).map((p) => ({ character_id: p.id, npc_id: null, nombre: p.name })),
    ...npcs.map((n) => ({ character_id: null, npc_id: n.id, nombre: n.name })),
  ]
}
