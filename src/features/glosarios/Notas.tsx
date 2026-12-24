import { useState } from 'react'
import type { Nota } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { TextArea, TextField } from '@/ui/form'
import { sectionColors } from '@/ui/tokens'
import { AccionesFormulario, GlosarioPagina, useEnvio, useFilas, useMutar, type FormProps } from './comun'

const COLOR = sectionColors.misiones

/** Formulario de nota: privada del máster (sin personaje) o la pestaña Información de un personaje. */
export function FormularioNota({ inicial, cerrar, personaje }: FormProps<Nota> & { personaje?: string }) {
  const { mesa, userId } = useMesa()
  const m = useMutar('notes')
  const { enviar, busy, error } = useEnvio(cerrar)
  const [v, setV] = useState({ title: inicial?.title ?? '', body: inicial?.body ?? '' })
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const fila = { title: v.title.trim(), body: v.body }
        void enviar(() =>
          inicial ? m.actualizar(inicial.id, fila) : m.insertar({ ...fila, mesa_id: mesa.id, author_id: userId, character_id: personaje ?? null }),
        )
      }}
    >
      <TextField label="Título" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} required maxLength={120} />
      <TextArea label="Texto" rows={10} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} />
      <AccionesFormulario busy={busy} error={error} color={COLOR} que={inicial?.title ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'Nota borrada.')} />
    </form>
  )
}

export function GlosarioNotas() {
  const q = useFilas<Nota>('notes', { eq: { character_id: null }, order: [['updated_at', 'desc']] })
  return (
    <GlosarioPagina
      titulo="Notas del máster"
      subtitulo="Privadas: solo tú las ves."
      color={COLOR}
      icono="pergamino"
      filas={q.data}
      cargando={q.isPending}
      error={q.error}
      buscarEn={(n) => `${n.title} ${n.body}`}
      textoNuevo="Nueva nota"
      vacio={{ titulo: 'Sin notas', cuerpo: 'Apunta tramas, secretos y pendientes de la campaña.' }}
      Formulario={FormularioNota}
      renderItem={(n) => (
        <>
          <span className="line-clamp-3 whitespace-pre-wrap text-sm text-text-muted">{n.body}</span>
          <span className="text-[13px] text-text-muted">Editada {new Date(n.updated_at).toLocaleDateString('es-CO')}</span>
        </>
      )}
    />
  )
}
