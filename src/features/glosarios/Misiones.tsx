import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Asignacion, Mision } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { CheckboxField, SelectField, TextArea, TextField } from '@/ui/form'
import { sectionColors } from '@/ui/tokens'
import { AccionesFormulario, GlosarioPagina, useEnvio, useFilas, useMutar, type FormProps } from './comun'
import { useGrupoCompleto } from './datos-mesa'

const COLOR = sectionColors.misiones
const ESTADOS = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'completada', label: 'Completada' },
  { value: 'incumplida', label: 'Incumplida' },
]

function Asignaciones({ mision }: { mision: Mision }) {
  const db = useDb()
  const grupo = useGrupoCompleto()
  const asignaciones = useQuery({
    queryKey: ['mission_assignments', mision.id],
    queryFn: () => db.select<Asignacion>('mission_assignments', { eq: { mission_id: mision.id }, order: [['created_at', 'asc']] }),
  })
  const lista = asignaciones.data ?? []
  const m = useMutar('mission_assignments')
  const [nuevos, setNuevos] = useState<Set<string>>(new Set())
  const { run, busy, error } = useAccion()
  const aprobados = (grupo.data ?? []).filter((d) => d.pj.status === 'approved')
  const libres = aprobados.filter((d) => !lista.some((a) => a.character_id === d.pj.id))
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 font-display text-lg" style={{ color: COLOR }}>
        Asignada a
      </h3>
      {error ? <p role="alert" className="m-0 text-[#f49a96]">{error}</p> : null}
      {lista.length === 0 ? <p className="m-0 text-sm text-text-muted">Nadie todavía.</p> : null}
      {lista.map((a) => (
        <div key={a.id} className="grid grid-cols-[1fr_11rem] items-end gap-2">
          <p className="m-0 pb-3 font-semibold">{aprobados.find((d) => d.pj.id === a.character_id)?.pj.name}</p>
          <SelectField label="Estado" value={a.status} options={ESTADOS} onChange={(e) => void run(() => m.actualizar(a.id, { status: e.target.value }))} />
        </div>
      ))}
      {libres.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-control border border-line p-3">
          <div className="flex flex-wrap gap-x-5">
            {libres.map((d) => (
              <CheckboxField
                key={d.pj.id}
                label={d.pj.name}
                checked={nuevos.has(d.pj.id)}
                onChange={(e) => {
                  const s = new Set(nuevos)
                  if (e.target.checked) s.add(d.pj.id)
                  else s.delete(d.pj.id)
                  setNuevos(s)
                }}
              />
            ))}
          </div>
          <div>
            <Button
              disabled={busy || nuevos.size === 0}
              onClick={async () => {
                const r = await run(async () => {
                  await db.rpc('assign_mission', { p_mission: mision.id, p_characters: [...nuevos] })
                  await m.refrescar()
                })
                if (r.ok) setNuevos(new Set())
              }}
            >
              Asignar
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function Formulario({ inicial, cerrar }: FormProps<Mision>) {
  const { mesa } = useMesa()
  const m = useMutar('missions')
  const { enviar, busy, error } = useEnvio(cerrar)
  const [v, setV] = useState({ name: inicial?.name ?? '', description: inicial?.description ?? '', reward: inicial?.reward ?? '', deadline: inicial?.deadline ?? '' })
  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          const fila = { ...v, name: v.name.trim() }
          void enviar(() => (inicial ? m.actualizar(inicial.id, fila) : m.insertar({ ...fila, mesa_id: mesa.id })))
        }}
      >
        <TextField label="Nombre" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={120} />
        <TextArea label="Descripción" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Recompensa" value={v.reward} onChange={(e) => setV({ ...v, reward: e.target.value })} />
          <TextField label="Plazo" value={v.deadline} onChange={(e) => setV({ ...v, deadline: e.target.value })} placeholder="Antes de la luna llena" />
        </div>
        <AccionesFormulario busy={busy} error={error} color={COLOR} que={inicial?.name ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'Misión borrada.')} />
      </form>
      {inicial ? <Asignaciones mision={inicial} /> : <p className="m-0 text-sm text-text-muted">Guárdala y ábrela de nuevo para asignarla a personajes.</p>}
    </div>
  )
}

export function Misiones() {
  const q = useFilas<Mision>('missions', { order: [['created_at', 'desc']] })
  return (
    <GlosarioPagina
      titulo="Misiones"
      subtitulo="Crea misiones y asígnalas a los personajes; ellos ven las suyas."
      color={COLOR}
      icono="misiones"
      filas={q.data}
      cargando={q.isPending}
      error={q.error}
      buscarEn={(m) => `${m.name} ${m.description}`}
      textoNuevo="Nueva misión"
      vacio={{ titulo: 'Sin misiones', cuerpo: 'Crea la primera misión de la campaña.' }}
      Formulario={Formulario}
      renderItem={(m) => (
        <>
          {m.reward ? <span className="text-sm text-cielo-ink">Recompensa: {m.reward}</span> : null}
          {m.deadline ? <span className="text-sm text-text-muted">Plazo: {m.deadline}</span> : null}
        </>
      )}
    />
  )
}
