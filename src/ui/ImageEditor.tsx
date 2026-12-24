import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  dibujarEncuadre, ENCUADRE_INICIAL, exportarImagen, ImageError, limitarEncuadre, ZOOM_MAX, ZOOM_MIN,
  type Encuadre, type FormaImagen, type ImagenCargada,
} from '@/lib/images'
import { mensajeDeError } from '@/lib/errors'
import { Button } from './Button'
import { Dialog } from './Dialog'

const MARCO: Record<FormaImagen, { w: number; h: number }> = { cuadrado: { w: 280, h: 280 }, retrato: { w: 240, h: 320 } }
const PASO_MOVER = 0.03
const PASO_ZOOM = 0.25

/**
 * Editor para acomodar una imagen antes de subirla: arrastrar para mover, zoom con el control o
 * los botones, voltear en horizontal o vertical. Todo se puede hacer también con el teclado.
 */
export function ImageEditor({
  imagen,
  forma,
  titulo = 'Ajustar imagen',
  onCancel,
  onConfirm,
}: {
  imagen: ImagenCargada
  forma: FormaImagen
  titulo?: string
  onCancel: () => void
  onConfirm: (blob: Blob) => Promise<void> | void
}) {
  const marco = MARCO[forma]
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const arrastre = useRef<{ x: number; y: number; e: Encuadre } | null>(null)
  const [e, setE] = useState<Encuadre>(ENCUADRE_INICIAL)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ayuda = useId()
  const img = { w: imagen.w, h: imagen.h }
  const aplicar = (nuevo: Encuadre) => setE(limitarEncuadre(nuevo, img, marco))

  useEffect(() => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = Math.round(marco.w * dpr)
    c.height = Math.round(marco.h * dpr)
    dibujarEncuadre(ctx, Object.assign(imagen.fuente, { w: imagen.w, h: imagen.h }), e, c.width, c.height)
  }, [e, imagen, marco.w, marco.h])

  const zoomA = (z: number) => aplicar({ ...e, zoom: Math.round(z * 100) / 100 })

  function onPointerDown(ev: PointerEvent<HTMLCanvasElement>) {
    ev.currentTarget.setPointerCapture(ev.pointerId)
    arrastre.current = { x: ev.clientX, y: ev.clientY, e }
  }
  function onPointerMove(ev: PointerEvent<HTMLCanvasElement>) {
    const a = arrastre.current
    if (!a) return
    aplicar({ ...a.e, x: a.e.x + (ev.clientX - a.x) / marco.w, y: a.e.y + (ev.clientY - a.y) / marco.h })
  }
  function onKeyDown(ev: KeyboardEvent<HTMLCanvasElement>) {
    const mover: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const m = mover[ev.key]
    if (m) {
      ev.preventDefault()
      aplicar({ ...e, x: e.x + m[0] * PASO_MOVER, y: e.y + m[1] * PASO_MOVER })
    } else if (ev.key === '+' || ev.key === '=') {
      ev.preventDefault()
      zoomA(e.zoom + PASO_ZOOM)
    } else if (ev.key === '-') {
      ev.preventDefault()
      zoomA(e.zoom - PASO_ZOOM)
    }
  }

  async function confirmar() {
    setBusy(true)
    setError(null)
    try {
      await onConfirm(await exportarImagen(imagen, e, forma))
    } catch (err) {
      setError(err instanceof ImageError ? err.message : mensajeDeError(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onCancel} title={titulo}>
      <p id={ayuda} className="m-0 mb-3 text-sm text-text-muted">
        Arrastra la imagen para acomodarla. Con el teclado: flechas para mover, + y − para el zoom.
      </p>
      <div className="flex justify-center">
        <canvas
          ref={canvasRef}
          data-editor-imagen
          tabIndex={0}
          role="img"
          aria-label="Vista previa del recorte"
          aria-describedby={ayuda}
          style={{ width: marco.w, height: marco.h, touchAction: 'none' }}
          className="cursor-grab rounded-control border border-line bg-surface-2 active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (arrastre.current = null)}
          onPointerCancel={() => (arrastre.current = null)}
          onWheel={(ev) => zoomA(e.zoom - Math.sign(ev.deltaY) * PASO_ZOOM)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="mt-4 grid gap-3">
        <div className="flex items-center gap-2">
          <Button aria-label="Alejar" onClick={() => zoomA(e.zoom - PASO_ZOOM)} disabled={e.zoom <= ZOOM_MIN}>
            −
          </Button>
          <label className="flex flex-1 flex-col text-sm font-semibold text-text-soft">
            Zoom
            <input
              type="range"
              min={ZOOM_MIN * 100}
              max={ZOOM_MAX * 100}
              step={5}
              value={Math.round(e.zoom * 100)}
              aria-valuetext={`${Math.round(e.zoom * 100)} %`}
              onChange={(ev) => zoomA(Number(ev.target.value) / 100)}
              className="mt-1 w-full accent-[#f08a5d]"
            />
          </label>
          <Button aria-label="Acercar" onClick={() => zoomA(e.zoom + PASO_ZOOM)} disabled={e.zoom >= ZOOM_MAX}>
            +
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button aria-pressed={e.voltearH} onClick={() => aplicar({ ...e, voltearH: !e.voltearH })}>
            Voltear horizontal
          </Button>
          <Button aria-pressed={e.voltearV} onClick={() => aplicar({ ...e, voltearV: !e.voltearV })}>
            Voltear vertical
          </Button>
          <Button onClick={() => aplicar(ENCUADRE_INICIAL)}>Centrar</Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="m-0 mt-3 text-sm font-semibold text-[#f49a96]">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button variant="primary" disabled={busy} onClick={() => void confirmar()}>
          {busy ? 'Subiendo…' : 'Usar imagen'}
        </Button>
      </div>
    </Dialog>
  )
}
