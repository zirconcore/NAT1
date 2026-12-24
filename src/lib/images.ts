const TIPOS = ['image/webp', 'image/png', 'image/jpeg']
const MAX_ENTRADA = 15 * 1024 * 1024
const MAX_SALIDA = 2 * 1024 * 1024

export class ImageError extends Error {}

/** Forma del recorte según el uso: cuadrado para avatares, logos e íconos; vertical para retratos. */
export type FormaImagen = 'cuadrado' | 'retrato'
export const SALIDA: Record<FormaImagen, { w: number; h: number }> = {
  cuadrado: { w: 512, h: 512 },
  retrato: { w: 600, h: 800 },
}

/**
 * Cómo se acomoda la imagen dentro del marco. x e y son el desplazamiento del centro en
 * fracciones del ancho y del alto del marco, así el mismo encuadre sirve en pantalla y al exportar.
 */
export type Encuadre = { zoom: number; x: number; y: number; voltearH: boolean; voltearV: boolean }
export const ENCUADRE_INICIAL: Encuadre = { zoom: 1, x: 0, y: 0, voltearH: false, voltearV: false }
export const ZOOM_MIN = 1
export const ZOOM_MAX = 4

type Tam = { w: number; h: number }
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Escala con la que la imagen cubre todo el marco con zoom 1. */
export function escalaBase(img: Tam, marco: Tam): number {
  return Math.max(marco.w / img.w, marco.h / img.h)
}

/** Ajusta zoom y desplazamiento para que la imagen siempre cubra el marco, sin bordes vacíos. */
export function limitarEncuadre(e: Encuadre, img: Tam, marco: Tam): Encuadre {
  const zoom = limitar(e.zoom, ZOOM_MIN, ZOOM_MAX)
  const s = escalaBase(img, marco) * zoom
  const maxX = Math.max(0, (img.w * s - marco.w) / 2) / marco.w
  const maxY = Math.max(0, (img.h * s - marco.h) / 2) / marco.h
  return { ...e, zoom, x: limitar(e.x, -maxX, maxX), y: limitar(e.y, -maxY, maxY) }
}

/** Dibuja la imagen con su encuadre en un lienzo de ancho × alto. */
export function dibujarEncuadre(ctx: CanvasRenderingContext2D, img: CanvasImageSource & Tam, e: Encuadre, ancho: number, alto: number) {
  const s = escalaBase(img, { w: ancho, h: alto }) * e.zoom
  const w = img.w * s
  const h = img.h * s
  ctx.clearRect(0, 0, ancho, alto)
  ctx.save()
  ctx.translate(ancho / 2 + e.x * ancho, alto / 2 + e.y * alto)
  ctx.scale(e.voltearH ? -1 : 1, e.voltearV ? -1 : 1)
  ctx.drawImage(img, -w / 2, -h / 2, w, h)
  ctx.restore()
}

/** Imagen ya decodificada, lista para el editor. */
export type ImagenCargada = { fuente: ImageBitmap; w: number; h: number }

/**
 * Revisa tipo y tamaño y decodifica la imagen entera. Un archivo corrupto, o que dice ser
 * imagen sin serlo, no se puede decodificar y se rechaza aquí, antes de abrir el editor.
 */
export async function cargarImagen(file: File): Promise<ImagenCargada> {
  if (!TIPOS.includes(file.type)) throw new ImageError('Usa una imagen WebP, PNG o JPG.')
  if (file.size > MAX_ENTRADA) throw new ImageError('La imagen pesa más de 15 MB.')
  let fuente: ImageBitmap
  try {
    fuente = await createImageBitmap(file)
  } catch {
    throw new ImageError('El archivo no es una imagen válida o está dañado.')
  }
  if (fuente.width < 1 || fuente.height < 1) throw new ImageError('El archivo no es una imagen válida o está dañado.')
  return { fuente, w: fuente.width, h: fuente.height }
}

/** Dibuja el recorte final en el tamaño de salida y lo convierte en WebP. */
export async function exportarImagen(img: ImagenCargada, e: Encuadre, forma: FormaImagen): Promise<Blob> {
  const { w, h } = SALIDA[forma]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ImageError('Tu navegador no pudo procesar la imagen.')
  ctx.imageSmoothingQuality = 'high'
  dibujarEncuadre(ctx, Object.assign(img.fuente, { w: img.w, h: img.h }), e, w, h)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.86))
  if (!blob) throw new ImageError('Tu navegador no pudo convertir la imagen.')
  if (blob.size > MAX_SALIDA) throw new ImageError('La imagen sigue pesando más de 2 MB. Prueba con una más pequeña.')
  return blob
}
