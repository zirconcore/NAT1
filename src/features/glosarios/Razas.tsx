import { useState } from 'react'
import { useBackend } from '@/app/backend-context'
import type { Raza } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { TextArea, TextField } from '@/ui/form'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { sectionColors } from '@/ui/tokens'
import { AccionesFormulario, EditorStats, GlosarioPagina, useEnvio, useFilas, useMutar, type FormProps } from './comun'

const COLOR = sectionColors.informacion

function Formulario({ inicial, cerrar }: FormProps<Raza>) {
  const { mesa, config } = useMesa()
  const { storage } = useBackend()
  const m = useMutar('races')
  const { enviar, busy, error } = useEnvio(cerrar)
  const [v, setV] = useState({ name: inicial?.name ?? '', description: inicial?.description ?? '', stats: inicial?.stats ?? {}, image_path: inicial?.image_path ?? null })
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const fila = { name: v.name.trim(), description: v.description, stats: Object.keys(v.stats).length > 0 ? v.stats : null, image_path: v.image_path }
        void enviar(() => (inicial ? m.actualizar(inicial.id, fila) : m.insertar({ ...fila, mesa_id: mesa.id })))
      }}
    >
      <div className="flex items-center gap-4">
        <StoredImage bucket="mesa-assets" path={v.image_path} alt="Imagen de la raza" fallback={v.name || '?'} shape="square" className="size-20 text-xl" />
        <ImagePicker
          label="Elegir imagen"
          onPick={async (blob) => {
            const path = `${mesa.id}/races/${crypto.randomUUID()}.webp`
            await storage.upload('mesa-assets', path, blob)
            setV((x) => ({ ...x, image_path: path }))
          }}
        />
      </div>
      <TextField label="Nombre" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={80} />
      <TextArea label="Descripción" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      {config ? (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 font-semibold text-text-soft">Puntos sugeridos (precargan la creación del personaje)</legend>
          <EditorStats config={config} valor={v.stats} onChange={(stats) => setV({ ...v, stats })} opcional />
        </fieldset>
      ) : null}
      <AccionesFormulario busy={busy} error={error} color={COLOR} que={inicial?.name ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'Raza borrada.')} />
    </form>
  )
}

export function GlosarioRazas() {
  const { config } = useMesa()
  const q = useFilas<Raza>('races', { order: [['name', 'asc']] })
  return (
    <GlosarioPagina
      titulo="Razas"
      subtitulo="Los jugadores eligen raza al crear su personaje; sus puntos son una sugerencia."
      color={COLOR}
      icono="raza"
      filas={q.data}
      cargando={q.isPending}
      error={q.error}
      buscarEn={(r) => `${r.name} ${r.description}`}
      textoNuevo="Nueva raza"
      vacio={{ titulo: 'Sin razas todavía', cuerpo: 'Si tu mesa no usa razas, puedes dejar esto vacío.' }}
      Formulario={Formulario}
      renderItem={(r) => (
        <>
          {r.stats ? (
            <span className="text-sm text-jade-ink tabular">
              {config?.primaryStats
                .filter((p) => r.stats?.[p.key] !== undefined)
                .map((p) => `${p.abbr} ${r.stats?.[p.key]}`)
                .join(' · ')}
            </span>
          ) : null}
          {r.description ? <span className="line-clamp-2 text-sm text-text-muted">{r.description}</span> : null}
        </>
      )}
    />
  )
}
