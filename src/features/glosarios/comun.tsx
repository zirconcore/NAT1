import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { SelectQuery } from '@/data/db'
import { useMesa } from '@/features/mesa/contexto'
import type { TemplateConfig } from '@/domain/rules/config'
import { Button } from '@/ui/Button'
import { ConfirmDialog, Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { Icon, type IconName } from '@/ui/Icon'
import { EmptyState, ErrorBox, Loading, PageHeader } from '@/ui/misc'
import { useToast } from '@/ui/Toast'
import { mensajeDeError } from '@/lib/errors'
import { useEscalonado } from '@/ui/motion'

/** Filas de una tabla de la mesa, con la clave [tabla, mesa, …] que refresca Realtime. */
export function useFilas<T>(tabla: string, q: SelectQuery = {}, extra: unknown[] = [], tablas?: string[]) {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: [tabla, mesa.id, q, ...extra],
    ...(tablas ? { meta: { tables: tablas } } : {}),
    queryFn: () => db.select<T>(tabla, { ...q, eq: { mesa_id: mesa.id, ...q.eq } }),
  })
}

/** Crear, editar y borrar filas de una tabla; al terminar refresca sus consultas. */
export function useMutar(tabla: string) {
  const db = useDb()
  const qc = useQueryClient()
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === tabla || ((q.meta?.tables as string[] | undefined) ?? []).includes(tabla) })
  return {
    insertar: async <T,>(fila: Record<string, unknown>) => {
      const [r] = await db.insert<T>(tabla, fila)
      await refrescar()
      return r as T
    },
    actualizar: async <T,>(id: string, patch: Record<string, unknown>) => {
      const [r] = await db.update<T>(tabla, { id }, patch)
      await refrescar()
      return r as T
    },
    borrar: async (match: Record<string, unknown>) => {
      await db.remove(tabla, match)
      await refrescar()
    },
    refrescar,
  }
}

/** Opciones de estadística, AC, recurso y habilidad secundaria para modificadores y buffs (spec §8.3). */
export function objetivosModificador(c: TemplateConfig): { value: string; label: string; hint?: string }[] {
  const out: { value: string; label: string; hint?: string }[] = []
  for (const p of c.primaryStats) {
    out.push({ value: `stat:${p.key}`, label: p.name, hint: p.abbr })
    if (c.secondaryStats.enabled) for (const s of c.secondaryStats.map[p.key] ?? []) out.push({ value: `stat:${s.key}`, label: `${s.name} (${p.abbr})`, hint: s.abbr })
  }
  for (const a of c.armorClass) out.push({ value: `ac:${a.key}`, label: `AC · ${a.name}` })
  for (const r of c.resources) out.push({ value: `resource:${r.key}`, label: `Máximo de ${r.name}` })
  if (c.secondarySkills.mode === 'predefined') for (const h of c.secondarySkills.list) out.push({ value: `skill2:${h.key}`, label: `Habilidad · ${h.name}` })
  return out
}

export const nombreObjetivo = (c: TemplateConfig, target: string) => objetivosModificador(c).find((o) => o.value === target)?.label ?? target

/** Editor de puntos por estadística principal (razas y NPC). */
export function EditorStats({ config, valor, onChange, opcional }: { config: TemplateConfig; valor: Record<string, number>; onChange: (v: Record<string, number>) => void; opcional?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {config.primaryStats.map((p) => (
        <TextField
          key={p.key}
          label={p.name}
          type="number"
          inputMode="numeric"
          value={valor[p.key] ?? ''}
          placeholder={opcional ? '—' : undefined}
          onChange={(e) => {
            const v = { ...valor }
            if (e.target.value === '') delete v[p.key]
            else v[p.key] = Math.trunc(Number(e.target.value))
            onChange(v)
          }}
        />
      ))}
    </div>
  )
}

export type FormProps<T> = { inicial: T | null; cerrar: () => void; nombreInicial?: string }

/**
 * Página de glosario: encabezado con color de sección, búsqueda, lista y un diálogo de edición.
 * Cada glosario aporta su formulario y cómo se ve cada elemento.
 */
export function GlosarioPagina<T extends { id: string; name?: string; title?: string }>({
  titulo,
  subtitulo,
  color,
  icono,
  filas,
  cargando,
  error,
  buscarEn,
  renderItem,
  Formulario,
  textoNuevo,
  vacio,
  filtros,
  crearDesdeBusqueda,
  arriba,
}: {
  titulo: string
  subtitulo?: string
  color: string
  icono: IconName
  filas: T[] | undefined
  cargando: boolean
  error: unknown
  buscarEn: (t: T) => string
  renderItem: (t: T) => ReactNode
  Formulario: (p: FormProps<T>) => ReactNode
  textoNuevo: string
  vacio: { titulo: string; cuerpo: string }
  filtros?: ReactNode
  /** Si la búsqueda no encuentra nada, ofrece «Crear «lo que escribiste»» (objetivo 26). */
  crearDesdeBusqueda?: boolean
  /** Contenido entre el buscador y la lista (pestañas, por ejemplo). */
  arriba?: ReactNode
}) {
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState<T | 'nuevo' | null>(null)
  const [nombreNuevo, setNombreNuevo] = useState<string | undefined>(undefined)
  const lista = useEscalonado<HTMLUListElement>(filas === undefined)
  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return (filas ?? []).filter((f) => !q || buscarEn(f).toLowerCase().includes(q))
  }, [filas, busqueda, buscarEn])
  return (
    <>
      <PageHeader
        title={titulo}
        subtitle={subtitulo}
        color={color}
        actions={
          <Button variant="primary" color={color} onClick={() => setEditando('nuevo')}>
            {textoNuevo}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <TextField className="min-w-56 flex-1" label="Buscar" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        {filtros}
      </div>
      {cargando ? <Loading /> : null}
      {error ? <ErrorBox message={mensajeDeError(error)} /> : null}
      {filas && filas.length === 0 ? <EmptyState title={vacio.titulo} body={vacio.cuerpo} /> : null}
      {filas && filas.length > 0 && visibles.length === 0 ? <p className="text-text-muted">Nada coincide con «{busqueda}».</p> : null}
      {crearDesdeBusqueda && busqueda.trim() && visibles.length === 0 ? (
        <div className="mb-4">
          <Button
            variant="primary"
            color={color}
            onClick={() => {
              setNombreNuevo(busqueda.trim())
              setEditando('nuevo')
            }}
          >
            Crear «{busqueda.trim()}»
          </Button>
        </div>
      ) : null}
      {arriba}
      <ul ref={lista} className="m-0 grid list-none gap-3 p-0 md:grid-cols-2 2xl:grid-cols-3" aria-label={titulo}>
        {visibles.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => setEditando(f)}
              className="flex h-full w-full flex-col gap-2 rounded-card border border-line bg-surface-1 p-4 text-left hover:bg-surface-2"
              style={{ borderLeft: `3px solid ${color}` }}
            >
              <span className="flex items-center gap-2">
                <Icon name={icono} color={color} />
                <span className="font-display text-lg font-semibold">{f.name ?? f.title}</span>
              </span>
              {renderItem(f)}
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={editando !== null} onClose={() => setEditando(null)} title={editando === 'nuevo' ? textoNuevo : `Editar ${(editando as T | null)?.name ?? (editando as T | null)?.title ?? ''}`} wide>
        {editando !== null ? (
          <Formulario
            inicial={editando === 'nuevo' ? null : editando}
            nombreInicial={editando === 'nuevo' ? nombreNuevo : undefined}
            cerrar={() => {
              setEditando(null)
              setNombreNuevo(undefined)
            }}
          />
        ) : null}
      </Dialog>
    </>
  )
}

/** Botones Guardar / Borrar de los formularios de glosario, con confirmación al borrar. */
export function AccionesFormulario({
  busy,
  error,
  puedeBorrar,
  onBorrar,
  color,
  que,
}: {
  busy: boolean
  error: string | null
  puedeBorrar: boolean
  onBorrar: () => Promise<void>
  color: string
  que: string
}) {
  const [confirmar, setConfirmar] = useState(false)
  return (
    <>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" color={color} disabled={busy}>
          Guardar
        </Button>
        {puedeBorrar ? (
          <button type="button" onClick={() => setConfirmar(true)} className="ml-auto min-h-11 rounded-control px-3 font-semibold text-[#f49a96] hover:bg-surface-2">
            Borrar
          </button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirmar}
        onClose={() => setConfirmar(false)}
        title={`¿Borrar ${que}?`}
        body="No se puede deshacer."
        confirmLabel="Borrar"
        busy={busy}
        onConfirm={async () => {
          setConfirmar(false)
          await onBorrar()
        }}
      />
    </>
  )
}

/** Envía un formulario de glosario: guarda, avisa y cierra. */
export function useEnvio(cerrar: () => void) {
  const accion = useAccion()
  const { toast } = useToast()
  return {
    ...accion,
    enviar: async (fn: () => Promise<unknown>, mensaje = 'Guardado.') => {
      const r = await accion.run(fn)
      if (r.ok) {
        toast(mensaje)
        cerrar()
      }
    },
  }
}
