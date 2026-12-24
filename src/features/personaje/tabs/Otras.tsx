import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Nota } from '@/data/api'
import { formatoBono } from '@/domain/rules/format'
import { useFilas } from '@/features/glosarios/comun'
import { Conocidos } from '@/features/glosarios/Conocidos'
import { FormularioNota } from '@/features/glosarios/Notas'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { CheckboxField, FormError, TextField } from '@/ui/form'
import { Badge, EmptyState } from '@/ui/misc'
import { SectionPanel } from '@/ui/SectionPanel'
import { sectionColors } from '@/ui/tokens'
import type { TabProps } from '../Hoja'

const ESTADO = { pendiente: '#f0cb7e', completada: '#86dcc0', incumplida: '#f49a96' } as const

export function TabMisiones({ f }: TabProps) {
  if (f.misiones.length === 0) return <EmptyState title="Sin misiones" body="Cuando el máster te asigne una, aparecerá aquí." />
  return (
    <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2" aria-label="Misiones">
      {f.misiones.map((a) => (
        <li key={a.id} className="rounded-card border border-line bg-surface-1 p-4" style={{ borderLeft: `3px solid ${sectionColors.misiones}` }}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 font-display text-lg font-semibold">{a.mision?.name}</h3>
            <Badge color={ESTADO[a.status]}>{a.status[0]?.toUpperCase() + a.status.slice(1)}</Badge>
          </div>
          {a.mision?.description ? <p className="m-0 mt-2 whitespace-pre-wrap text-text-soft">{a.mision.description}</p> : null}
          {a.mision?.reward ? <p className="m-0 mt-2 text-sm text-cielo-ink">Recompensa: {a.mision.reward}</p> : null}
          {a.mision?.deadline ? <p className="m-0 text-sm text-text-muted">Plazo: {a.mision.deadline}</p> : null}
        </li>
      ))}
    </ul>
  )
}

export function TabInformacion({ f }: TabProps) {
  const notas = useFilas<Nota>('notes', { eq: { character_id: f.pj.id }, order: [['updated_at', 'desc']] })
  const [editando, setEditando] = useState<Nota | 'nueva' | null>(null)
  return (
    <SectionPanel title="Información" icon="informacion" color={sectionColors.informacion} actions={<Button onClick={() => setEditando('nueva')}>Nueva nota</Button>}>
      {notas.data?.length === 0 ? <p className="m-0 text-sm text-text-muted">Anota historia, objetivos y lo que va pasando. El máster también lo ve.</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {notas.data?.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => setEditando(n)} className="w-full rounded-control border border-line p-3 text-left hover:bg-surface-2">
              <span className="block font-semibold">{n.title}</span>
              <span className="line-clamp-3 block whitespace-pre-wrap text-sm text-text-muted">{n.body}</span>
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={editando !== null} onClose={() => setEditando(null)} title={editando === 'nueva' ? 'Nueva nota' : 'Editar nota'} wide>
        {editando !== null ? <FormularioNota inicial={editando === 'nueva' ? null : editando} personaje={f.pj.id} cerrar={() => setEditando(null)} /> : null}
      </Dialog>
    </SectionPanel>
  )
}

export function TabConocidos({ f }: TabProps) {
  return (
    <SectionPanel title="Conocidos" icon="conocidos" color={sectionColors.conocidos}>
      <Conocidos desde={{ character_id: f.pj.id }} />
    </SectionPanel>
  )
}

export function TabSecundarias({ f, hoja, config, esMaster, refrescar }: TabProps) {
  const db = useDb()
  const { run, busy, error } = useAccion()
  const editable = esMaster
  return (
    <SectionPanel title="Habilidades secundarias" icon="estadisticas" color={sectionColors.armorClass}>
      <FormError message={error} />
      {f.secundarias.length === 0 ? <p className="m-0 text-sm text-text-muted">Sin habilidades secundarias.</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {f.secundarias.map((s, i) => {
          const calc = hoja.habilidadesSecundarias[i]
          const stat = config.primaryStats.find((p) => p.key === s.stat_key)
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-3">
              <span className="font-semibold">{s.name}</span>
              {stat ? <span className="text-sm text-text-muted">{stat.abbr}</span> : null}
              {s.proficient ? <Badge color="#86dcc0">Competente</Badge> : null}
              <strong className="ml-auto font-display text-xl tabular">{formatoBono(calc?.total ?? 0)}</strong>
              {editable ? (
                <div className="flex w-full flex-wrap items-end gap-3">
                  <CheckboxField
                    label="Competente"
                    checked={s.proficient}
                    onChange={async (e) => {
                      const r = await run(() => db.update('secondary_skills', { id: s.id }, { proficient: e.target.checked }))
                      if (r.ok) await refrescar()
                    }}
                  />
                  <TextField
                    className="w-28"
                    label={`Bono extra (${s.name})`}
                    type="number"
                    inputMode="numeric"
                    defaultValue={s.extra_bonus}
                    disabled={busy}
                    onBlur={async (e) => {
                      const n = Math.trunc(Number(e.target.value))
                      if (n === s.extra_bonus) return
                      const r = await run(() => db.update('secondary_skills', { id: s.id }, { extra_bonus: n }))
                      if (r.ok) await refrescar()
                    }}
                  />
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </SectionPanel>
  )
}

