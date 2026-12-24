import { useId, useRef, useState, type PointerEvent } from 'react'
import { hexAHsv, hsvAHex, normalizarHex, type Hsv } from '@/lib/color'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { TextField } from './form'
import { textoSobre } from './misc'

export type ColorConNombre = { key: string; name: string; hex: string }

/**
 * Selector como el de Photoshop: un cuadro de saturación y brillo, una barra de tono y el código
 * hexadecimal. Los tres controles deslizantes hacen lo mismo que el cuadro con el teclado.
 */
export function ColorPicker({
  inicial = '#7b4fd6',
  onGuardar,
  onCancel,
}: {
  inicial?: string
  onGuardar: (color: { name: string; hex: string }) => void
  onCancel: () => void
}) {
  const [hsv, setHsv] = useState<Hsv>(hexAHsv(inicial))
  const [textoHex, setTextoHex] = useState(inicial)
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState<string | null>(null)
  const cuadro = useRef<HTMLDivElement>(null)
  const arrastrando = useRef(false)
  const hex = hsvAHex(hsv)
  const idNombre = useId()

  const cambiar = (n: Hsv) => {
    setHsv(n)
    setTextoHex(hsvAHex(n))
  }
  const desdePuntero = (e: PointerEvent<HTMLDivElement>) => {
    const r = cuadro.current?.getBoundingClientRect()
    if (!r) return
    const s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    cambiar({ ...hsv, s, v })
  }

  return (
    <Dialog open onClose={onCancel} title="Nuevo color">
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <div>
          <div
            ref={cuadro}
            aria-hidden="true"
            className="relative h-44 w-full cursor-crosshair touch-none rounded-control"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv.h} 100% 50%)` }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              arrastrando.current = true
              desdePuntero(e)
            }}
            onPointerMove={(e) => arrastrando.current && desdePuntero(e)}
            onPointerUp={() => (arrastrando.current = false)}
          >
            <span
              className="pointer-events-none absolute size-5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#151315]"
              style={{ left: `${hsv.s * 100}%`, bottom: `${hsv.v * 100}%`, background: hex }}
            />
          </div>
          <label className="mt-3 block text-sm font-semibold text-text-soft">
            Tono
            <input
              type="range"
              min={0}
              max={359}
              value={Math.round(hsv.h)}
              onChange={(e) => cambiar({ ...hsv, h: Number(e.target.value) })}
              className="mt-1 h-3 w-full cursor-pointer appearance-none rounded-full"
              style={{ background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
            />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold text-text-soft">
              Saturación
              <input type="range" min={0} max={100} value={Math.round(hsv.s * 100)} aria-valuetext={`${Math.round(hsv.s * 100)} %`} onChange={(e) => cambiar({ ...hsv, s: Number(e.target.value) / 100 })} className="mt-1 w-full accent-[#f08a5d]" />
            </label>
            <label className="text-sm font-semibold text-text-soft">
              Brillo
              <input type="range" min={0} max={100} value={Math.round(hsv.v * 100)} aria-valuetext={`${Math.round(hsv.v * 100)} %`} onChange={(e) => cambiar({ ...hsv, v: Number(e.target.value) / 100 })} className="mt-1 w-full accent-[#f08a5d]" />
            </label>
          </div>
        </div>
        <div className="grid content-start gap-3">
          <div className="flex h-20 items-center justify-center rounded-control border border-line font-bold" style={{ background: hex, color: textoSobre(hex) }}>
            {nombre || 'Muestra'}
          </div>
          <TextField
            label="Código"
            value={textoHex}
            maxLength={7}
            onChange={(e) => {
              setTextoHex(e.target.value)
              const n = normalizarHex(e.target.value)
              if (n) setHsv(hexAHsv(n))
            }}
            error={normalizarHex(textoHex) ? undefined : 'Usa 6 dígitos, como #7b4fd6'}
          />
        </div>
      </div>
      <form
        className="mt-4 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!nombre.trim()) return setError('Ponle un nombre al color.')
          onGuardar({ name: nombre.trim(), hex })
        }}
      >
        <TextField id={idNombre} label="Nombre del color" value={nombre} maxLength={30} onChange={(e) => setNombre(e.target.value)} error={error ?? undefined} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onCancel}>Cancelar</Button>
          <Button type="submit" variant="primary">
            Guardar color
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/**
 * Muestras de color con nombre (un grupo de opciones) y «Nuevo…», que abre el selector. El color
 * nuevo se agrega a la paleta con onCrear, que devuelve su clave.
 */
export function ColorSelect({
  label,
  palette,
  value,
  onChange,
  onCrear,
}: {
  label: string
  palette: readonly ColorConNombre[]
  value: string
  onChange: (key: string) => void
  onCrear?: (c: { name: string; hex: string }) => string
}) {
  const [creando, setCreando] = useState(false)
  const nombreGrupo = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold text-text-soft">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {palette.map((c) => (
          <label key={c.key} className="inline-flex cursor-pointer items-center">
            <input type="radio" name={nombreGrupo} value={c.key} checked={value === c.key} onChange={() => onChange(c.key)} className="peer sr-only" />
            <span
              className="inline-flex min-h-9 items-center rounded-full border-2 border-transparent px-3 text-sm font-bold peer-checked:border-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2"
              style={{ background: c.hex, color: textoSobre(c.hex) }}
            >
              {c.name}
            </span>
          </label>
        ))}
        {onCrear ? (
          <button type="button" onClick={() => setCreando(true)} className="inline-flex min-h-9 items-center rounded-full border border-dashed border-line px-3 text-sm font-bold text-text-soft hover:bg-surface-2">
            Nuevo…
          </button>
        ) : null}
      </div>
      {creando && onCrear ? (
        <ColorPicker
          onCancel={() => setCreando(false)}
          onGuardar={(c) => {
            onChange(onCrear(c))
            setCreando(false)
          }}
        />
      ) : null}
    </fieldset>
  )
}
