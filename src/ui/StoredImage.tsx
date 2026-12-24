import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useBackend } from '@/app/backend-context'
import { cargarImagen, ImageError, type FormaImagen, type ImagenCargada } from '@/lib/images'
import { ImageEditor } from './ImageEditor'

/** Imagen guardada en Storage; si no hay, muestra las iniciales. */
export function StoredImage({
  bucket,
  path,
  alt,
  fallback,
  className = '',
  shape = 'round',
}: {
  bucket: string
  path: string | null | undefined
  alt: string
  fallback: string
  className?: string
  shape?: 'round' | 'hex' | 'square'
}) {
  const { storage } = useBackend()
  const q = useQuery({
    queryKey: ['storage', bucket, path],
    enabled: Boolean(path),
    staleTime: 50 * 60_000,
    queryFn: () => storage.url(bucket, path ?? ''),
  })
  const forma = shape === 'round' ? 'rounded-full' : shape === 'hex' ? 'hexagono' : 'rounded-control'
  if (q.data) return <img src={q.data} alt={alt} className={`${forma} object-cover ${className}`} />
  return (
    <span {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })} className={`${forma} inline-flex items-center justify-center bg-surface-2 font-display font-semibold text-brasa-ink ${className}`}>
      {fallback.slice(0, 2).toUpperCase()}
    </span>
  )
}

/**
 * Botón para elegir una imagen. Antes de subirla abre el editor para moverla, recortarla, hacer
 * zoom y voltearla; entrega el recorte ya convertido en WebP.
 */
export function ImagePicker({
  label,
  onPick,
  disabled,
  forma = 'cuadrado',
}: {
  label: string
  onPick: (b: Blob) => Promise<void> | void
  disabled?: boolean
  forma?: FormaImagen
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [imagen, setImagen] = useState<ImagenCargada | null>(null)
  const cerrar = () => {
    imagen?.fuente.close()
    setImagen(null)
  }
  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
        className="min-h-11 rounded-control border border-line px-4 font-bold text-text-soft hover:bg-surface-2 disabled:opacity-60"
      >
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/webp,image/png,image/jpeg"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setError(null)
          try {
            setImagen(await cargarImagen(f))
          } catch (err) {
            setError(err instanceof ImageError ? err.message : 'No se pudo abrir la imagen.')
          }
        }}
      />
      {error ? (
        <p role="alert" className="m-0 mt-1 text-sm font-semibold text-[#f49a96]">
          {error}
        </p>
      ) : null}
      {imagen ? (
        <ImageEditor
          imagen={imagen}
          forma={forma}
          onCancel={cerrar}
          onConfirm={async (blob) => {
            await onPick(blob)
            cerrar()
          }}
        />
      ) : null}
    </div>
  )
}
