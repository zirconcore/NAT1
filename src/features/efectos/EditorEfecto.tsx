import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Tirada } from '@/data/api'
import type { TemplateConfig } from '@/domain/rules/config'
import { describirEfecto, parseDados, rangoDados, type Cantidad, type EfectoSpec } from '@/domain/rules/efectos'
import { objetivosModificador } from '@/features/glosarios/comun'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { Combobox, MultiCombobox } from '@/ui/Combobox'
import { SelectField, TextField } from '@/ui/form'
import { Icon } from '@/ui/Icon'

export const TIPOS_EFECTO: { value: EfectoSpec['type']; label: string }[] = [
  { value: 'buff', label: 'Subir o bajar una estadística' },
  { value: 'recover', label: 'Recuperar un recurso' },
  { value: 'damage', label: 'Restar un recurso' },
  { value: 'add_condition', label: 'Aplicar un estado' },
  { value: 'remove_condition', label: 'Quitar estados' },
]

/** Efecto nuevo del tipo pedido, con valores razonables. */
export function efectoNuevo(config: TemplateConfig, tipo: EfectoSpec['type']): EfectoSpec {
  const recurso = config.resources[0]?.key ?? ''
  switch (tipo) {
    case 'buff':
      return { type: 'buff', target: objetivosModificador(config)[0]?.value ?? '', amount: { fixed: 1 }, turns: { fixed: 2 } }
    case 'recover':
    case 'damage':
      return { type: tipo, resource: recurso, amount: { fixed: 1 } }
    case 'add_condition':
      return { type: 'add_condition', condition: config.conditions[0]?.key ?? '', turns: { fixed: 2 } }
    case 'remove_condition':
      return { type: 'remove_condition', conditions: [] }
  }
}

/** Cantidad fija o tirada («2d4+2»). */
function CampoCantidad({ label, valor, onChange, min }: { label: string; valor: Cantidad; onChange: (c: Cantidad) => void; min?: number }) {
  const esDado = 'dice' in valor
  const invalido = esDado && !parseDados(valor.dice)
  return (
    <div className="flex flex-wrap items-end gap-2">
      <SelectField
        className="w-32"
        label={`${label}: tipo`}
        value={esDado ? 'dado' : 'fijo'}
        onChange={(e) => onChange(e.target.value === 'dado' ? { dice: '1d6' } : { fixed: min ?? 1 })}
        options={[
          { value: 'fijo', label: 'Fija' },
          { value: 'dado', label: 'Con dado' },
        ]}
      />
      {esDado ? (
        <TextField className="w-32" label={label} hint="Por ejemplo 2d4+2" value={valor.dice} error={invalido ? 'Escribe algo como 1d6 o 2d4+2' : undefined} onChange={(e) => onChange({ dice: e.target.value })} />
      ) : (
        <TextField className="w-28" label={label} type="number" inputMode="numeric" min={min} value={String(valor.fixed)} onChange={(e) => onChange({ fixed: Math.trunc(Number(e.target.value) || 0) })} />
      )}
    </div>
  )
}

/** Cuánto dura: sin duración, N turnos del afectado o hasta el fin del combate. */
function CampoDuracion({ turns, untilCombatEnd, onChange }: { turns: Cantidad | null; untilCombatEnd?: boolean; onChange: (turns: Cantidad | null, fin: boolean) => void }) {
  const modo = untilCombatEnd ? 'fin' : turns ? 'turnos' : 'siempre'
  return (
    <div className="flex flex-wrap items-end gap-2">
      <SelectField
        className="w-56"
        label="Duración"
        value={modo}
        onChange={(e) => onChange(e.target.value === 'turnos' ? { fixed: 2 } : null, e.target.value === 'fin')}
        options={[
          { value: 'turnos', label: 'Por turnos del afectado' },
          { value: 'fin', label: 'Hasta el fin del combate' },
          { value: 'siempre', label: 'Hasta que el máster lo quite' },
        ]}
      />
      {turns && !untilCombatEnd ? <CampoCantidad label="Turnos" valor={turns} min={1} onChange={(t) => onChange(t, false)} /> : null}
    </div>
  )
}

/** Formulario de un efecto del motor (objetivo 17). Lo usan el máster, los ítems y las habilidades. */
export function EditorEfecto({ config, valor, onChange, titulo }: { config: TemplateConfig; valor: EfectoSpec; onChange: (e: EfectoSpec) => void; titulo?: string }) {
  const recursos = config.resources.map((r) => ({ value: r.key, label: r.name }))
  const estados = config.conditions.map((c) => ({ value: c.key, label: c.name }))
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-control border border-line p-3">
      <legend className="px-1 font-semibold">{titulo ?? 'Efecto'}</legend>
      <SelectField className="sm:max-w-sm" label="Qué hace" value={valor.type} onChange={(e) => onChange(efectoNuevo(config, e.target.value as EfectoSpec['type']))} options={TIPOS_EFECTO} />
      {valor.type === 'buff' ? (
        <>
          <Combobox label="Estadística o valor" options={objetivosModificador(config)} value={valor.target} onChange={(v) => onChange({ ...valor, target: v ?? '' })} />
          <CampoCantidad label="Cuánto (negativo baja)" valor={valor.amount} onChange={(amount) => onChange({ ...valor, amount })} />
          <CampoDuracion turns={valor.turns} untilCombatEnd={valor.untilCombatEnd} onChange={(turns, fin) => onChange({ ...valor, turns, untilCombatEnd: fin || undefined })} />
        </>
      ) : null}
      {valor.type === 'recover' || valor.type === 'damage' ? (
        <>
          <SelectField className="sm:max-w-xs" label="Recurso" value={valor.resource} options={recursos} onChange={(e) => onChange({ ...valor, resource: e.target.value })} />
          <CampoCantidad label="Cuánto" valor={valor.amount} min={0} onChange={(amount) => onChange({ ...valor, amount })} />
        </>
      ) : null}
      {valor.type === 'add_condition' ? (
        <>
          <Combobox label="Estado" options={estados} value={valor.condition} onChange={(v) => onChange({ ...valor, condition: v ?? '' })} emptyText="La mesa no tiene estados. Agrégalos en Reglas." />
          <CampoDuracion turns={valor.turns} untilCombatEnd={valor.untilCombatEnd} onChange={(turns, fin) => onChange({ ...valor, turns, untilCombatEnd: fin || undefined })} />
        </>
      ) : null}
      {valor.type === 'remove_condition' ? <MultiCombobox label="Estados que quita" options={estados} values={valor.conditions} onChange={(conditions) => onChange({ ...valor, conditions })} /> : null}
      <p className="m-0 text-sm text-text-muted" aria-live="polite">
        {describirEfecto(config, valor)}
      </p>
    </fieldset>
  )
}

/** Lista de efectos (pociones con varios efectos, habilidades, filas de resultado). */
export function EditorEfectos({ config, valor, onChange, nombre = 'Efecto' }: { config: TemplateConfig; valor: EfectoSpec[]; onChange: (e: EfectoSpec[]) => void; nombre?: string }) {
  return (
    <div className="flex flex-col gap-3">
      {valor.map((e, i) => (
        <div key={i} className="flex flex-col gap-1">
          <EditorEfecto config={config} titulo={`${nombre} ${i + 1}`} valor={e} onChange={(x) => onChange(valor.map((y, j) => (j === i ? x : y)))} />
          <button type="button" className="min-h-11 self-start rounded-control px-3 text-sm font-semibold text-[#f49a96] hover:bg-surface-2" onClick={() => onChange(valor.filter((_, j) => j !== i))}>
            Quitar {nombre.toLowerCase()} {i + 1}
          </button>
        </div>
      ))}
      <div>
        <Button onClick={() => onChange([...valor, efectoNuevo(config, 'recover')])}>Agregar {nombre.toLowerCase()}</Button>
      </div>
    </div>
  )
}

/**
 * Pide lo que salió en una tirada: con dado físico se escribe; con el dado virtual se tira en el
 * servidor (decisión 6) y queda en los eventos.
 */
export function CampoTirada({ dice, motivo, valor, onChange }: { dice: string; motivo: string; valor: string; onChange: (v: string) => void }) {
  const db = useDb()
  const { mesa } = useMesa()
  const accion = useAccion()
  const d = parseDados(dice)
  const rango = d ? rangoDados(d) : null
  const [detalle, setDetalle] = useState<string | null>(null)
  return (
    <div className="flex flex-wrap items-end gap-2">
      <TextField
        className="w-40"
        label={`Lo que salió en ${dice}`}
        hint={rango ? `Entre ${rango.min} y ${rango.max}` : undefined}
        type="number"
        inputMode="numeric"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        error={accion.error ?? undefined}
      />
      <Button
        disabled={accion.busy || !d}
        onClick={async () => {
          const r = await accion.run(() => db.rpc<Tirada>('roll_dice', { p_mesa: mesa.id, p_expr: dice, p_motivo: motivo }))
          if (r.ok) {
            onChange(String(r.value.total))
            setDetalle(`${r.value.rolls.join(' + ')}${r.value.plus ? ` ${r.value.plus > 0 ? '+' : '−'} ${Math.abs(r.value.plus)}` : ''} = ${r.value.total}`)
          }
        }}
      >
        <Icon name="dado" size={18} />
        Dado virtual<span className="sr-only"> para {dice}</span>
      </Button>
      {detalle ? (
        <p className="m-0 mb-3 text-sm text-text-soft" aria-live="polite">
          Salió {detalle}
        </p>
      ) : null}
    </div>
  )
}
