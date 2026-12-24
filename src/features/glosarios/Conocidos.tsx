import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useDb } from '@/app/backend-context'
import type { MiembroGrupo, Npc, Relacion } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { FormError, SelectField, TextField } from '@/ui/form'
import { Badge, EmptyState } from '@/ui/misc'
import { useAccion } from '@/app/backend-context'
import { sectionColors } from '@/ui/tokens'
import { useFilas, useMutar } from './comun'

const AFINIDAD = {
  amistad: { texto: 'Amistad', color: '#86dcc0' },
  neutral: { texto: 'Neutral', color: '#b3aaa3' },
  enemistad: { texto: 'Enemistad', color: '#f49a96' },
} as const

/** Conocidos de un personaje o de un NPC (tabla relationships, spec §4.3). */
export function Conocidos({ desde }: { desde: { character_id: string } | { npc_id: string } }) {
  const ctx = useMesa()
  const db = useDb()
  const m = useMutar('relationships')
  const esMaster = ctx.rol === 'master'
  const filtro = 'character_id' in desde ? { from_character_id: desde.character_id } : { from_npc_id: desde.npc_id }
  const lista = useFilas<Relacion>('relationships', { eq: filtro, order: [['created_at', 'asc']] })
  const grupo = useQuery({ queryKey: ['characters', ctx.mesa.id, 'party'], queryFn: () => db.rpc<MiembroGrupo[]>('party', { p_mesa: ctx.mesa.id }) })
  const npcs = useFilas<Npc>('npcs', { order: [['name', 'asc']] }, [], undefined)
  const [tipo, setTipo] = useState<'nombre' | 'personaje' | 'npc'>('nombre')
  const [destino, setDestino] = useState('')
  const [afinidad, setAfinidad] = useState<Relacion['affinity']>('neutral')
  const [nota, setNota] = useState('')
  const { run, busy, error } = useAccion()
  const propio = 'character_id' in desde ? desde.character_id : null
  const personajes = (grupo.data ?? []).filter((p) => p.id !== propio)
  return (
    <div className="flex flex-col gap-4">
      {lista.data && lista.data.length === 0 ? <EmptyState title="Sin conocidos" body="Anota a quién conoce y qué relación tienen." /> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Conocidos">
        {lista.data?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-control border border-line p-3">
            <span className="font-semibold">{r.target_label}</span>
            <Badge color={AFINIDAD[r.affinity].color}>{AFINIDAD[r.affinity].texto}</Badge>
            {r.note ? <span className="w-full text-sm text-text-muted sm:w-auto">{r.note}</span> : null}
            <button type="button" className="ml-auto min-h-11 rounded-control px-3 text-sm font-semibold text-[#f49a96]" onClick={() => void run(() => m.borrar({ id: r.id }))}>
              Quitar<span className="sr-only"> a {r.target_label}</span>
            </button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault()
          const hacia = tipo === 'nombre' ? { to_name: destino.trim() } : tipo === 'personaje' ? { to_character_id: destino } : { to_npc_id: destino }
          const r = await run(() => m.insertar({ mesa_id: ctx.mesa.id, ...('character_id' in desde ? { from_character_id: desde.character_id } : { from_npc_id: desde.npc_id }), ...hacia, affinity: afinidad, note: nota }))
          if (r.ok) {
            setDestino('')
            setNota('')
          }
        }}
      >
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
        <SelectField
          label="Tipo de conocido"
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value as typeof tipo)
            setDestino('')
          }}
          options={[
            { value: 'nombre', label: 'Nombre libre' },
            { value: 'personaje', label: 'Personaje del grupo' },
            ...(esMaster ? [{ value: 'npc', label: 'NPC' }] : []),
          ]}
        />
        {tipo === 'nombre' ? (
          <TextField label="Nombre del conocido" value={destino} onChange={(e) => setDestino(e.target.value)} />
        ) : (
          <SelectField
            label={tipo === 'npc' ? 'NPC' : 'Personaje'}
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            options={[{ value: '', label: 'Elige…' }, ...(tipo === 'npc' ? (npcs.data ?? []).filter((n) => !('npc_id' in desde) || n.id !== desde.npc_id) : personajes).map((x) => ({ value: x.id, label: x.name }))]}
          />
        )}
        <SelectField label="Afinidad" value={afinidad} onChange={(e) => setAfinidad(e.target.value as Relacion['affinity'])} options={Object.entries(AFINIDAD).map(([k, a]) => ({ value: k, label: a.texto }))} />
        <TextField label="Nota" value={nota} onChange={(e) => setNota(e.target.value)} />
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" color={sectionColors.conocidos} disabled={busy || !destino.trim()}>
            Agregar conocido
          </Button>
        </div>
      </form>
    </div>
  )
}
