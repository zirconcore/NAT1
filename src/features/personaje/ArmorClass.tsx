import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import { formatoAC, formatoBono } from '@/domain/rules/format'
import type { ValorAC } from '@/domain/rules/sheet'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { useToast } from '@/ui/Toast'

const bono = (n: number) => (n === 0 ? '—' : formatoBono(n))

/**
 * Tabla de armor class con su desglose (objetivo 20). El máster cambia la base y suma un ajuste
 * con motivo; el jugador lo ve como una columna más.
 */
export function TablaArmorClass({ ac, esMaster, destino }: { ac: readonly ValorAC[]; esMaster: boolean; destino: { character_id: string | null; npc_id: string | null } }) {
  const [editar, setEditar] = useState<ValorAC | null>(null)
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla de armor class">
      <table className="w-full border-collapse text-sm tabular">
        <caption className="sr-only">Armor class</caption>
        <thead>
          <tr className="text-left text-text-muted">
            <th scope="col" className="py-1 pr-2 font-semibold">AC</th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">Base</th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">
              <abbr title="Estadística">Est.</abbr>
            </th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">
              <abbr title="Competencia">Comp.</abbr>
            </th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">Ítems</th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">Buffo</th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">
              <abbr title="Habilidad">Hab.</abbr>
            </th>
            <th scope="col" className="px-1 py-1 text-right font-semibold">Ajuste</th>
            <th scope="col" className="py-1 pl-1 text-right font-semibold">Total</th>
            {esMaster ? <th scope="col" className="sr-only">Editar</th> : null}
          </tr>
        </thead>
        <tbody>
          {ac.map((a) => (
            <tr key={a.key} className="border-t border-line" data-ac={a.key}>
              <th scope="row" className="py-1.5 pr-2 text-left font-semibold text-text-soft">
                {a.name}
              </th>
              <td className="px-1 text-right">
                {a.esTirada ? 'd20' : a.base}
                {a.baseCambiada ? <span className="sr-only"> (cambiada por el máster)</span> : null}
                {a.baseCambiada ? <span aria-hidden="true">*</span> : null}
              </td>
              <td className="px-1 text-right">{bono(a.estadistica)}</td>
              <td className="px-1 text-right">{bono(a.competencia)}</td>
              <td className="px-1 text-right">{bono(a.items)}</td>
              <td className="px-1 text-right">{bono(a.buff)}</td>
              <td className="px-1 text-right">{bono(a.habilidad)}</td>
              <td className="px-1 text-right" title={a.motivo ?? undefined}>
                {bono(a.ajuste)}
                {a.motivo ? <span className="block text-xs text-text-muted">{a.motivo}</span> : null}
              </td>
              <td className="pl-1 text-right font-display text-xl font-bold">{formatoAC(a)}</td>
              {esMaster ? (
                <td className="pl-1 text-right">
                  <button type="button" className="min-h-11 rounded-control px-2 text-sm font-semibold text-brasa-ink hover:bg-surface-2" onClick={() => setEditar(a)}>
                    Editar<span className="sr-only"> {a.name}</span>
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {editar ? <EditarAC a={editar} destino={destino} cerrar={() => setEditar(null)} /> : null}
    </div>
  )
}

export function EditarAC({ a, destino, cerrar }: { a: ValorAC; destino: { character_id: string | null; npc_id: string | null }; cerrar: () => void }) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [base, setBase] = useState(a.baseCambiada ? String(a.base) : '')
  const [ajuste, setAjuste] = useState(a.ajuste ? String(a.ajuste) : '')
  const [motivo, setMotivo] = useState(a.motivo ?? '')
  const guardar = async (b: string, aj: string, m: string) => {
    const r = await accion.run(() =>
      db.rpc('set_ac_override', {
        p_character: destino.character_id,
        p_npc: destino.npc_id,
        p_key: a.key,
        p_base: b === '' ? null : Math.trunc(Number(b)),
        p_ajuste: aj === '' ? null : Math.trunc(Number(aj)),
        p_motivo: m,
      }),
    )
    if (r.ok) {
      await qc.invalidateQueries()
      toast(`${a.name} actualizado.`)
      cerrar()
    }
  }
  return (
    <Dialog open onClose={cerrar} title={`Editar ${a.name}`}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void guardar(base, ajuste, motivo)
        }}
      >
        <FormError message={accion.error} />
        {a.esTirada ? (
          <p className="m-0 text-text-soft">La base de {a.name} es una tirada de d20.</p>
        ) : (
          <TextField label="Base" hint="Vacío: la de las reglas" type="number" inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} />
        )}
        <TextField label="Ajuste del máster" hint="Positivo o negativo" type="number" inputMode="numeric" value={ajuste} onChange={(e) => setAjuste(e.target.value)} />
        <TextField label="Motivo" maxLength={80} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => void guardar('', '', '')}>Quitar cambios</Button>
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={accion.busy}>
            Guardar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
