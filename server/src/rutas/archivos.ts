import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import sharp from 'sharp'
import { comoUsuario } from '../db/como-usuario.ts'
import { ErrorApi } from '../errores.ts'
import { sesionCompleta, type Ctx, type Deps, type Env } from '../tipos.ts'

const BUCKETS = new Set(['avatars', 'portraits', 'mesa-assets'])
const SEGMENTO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
export const MAX_BYTES = 2 * 1024 * 1024
/** Lado máximo que se guarda; una imagen más grande se reduce sin deformarla. */
export const MAX_LADO = 2048
/** Píxeles máximos al decodificar: corta las «bombas» de descompresión antes de gastar memoria. */
const MAX_PIXELES = 40_000_000

/** Tipo real por los primeros bytes: solo WebP, PNG y JPEG. Nunca se confía en el encabezado. */
export function tipoDeImagen(b: Uint8Array): string | null {
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n))
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp'
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  return null
}

/**
 * Decodifica la imagen completa y la vuelve a guardar como WebP desde sus píxeles. Lo que no se
 * pueda decodificar (archivo corrupto o disfrazado) se rechaza, y en la copia nueva no sobreviven
 * metadatos, bytes pegados al final ni nada que no sea la imagen.
 */
export async function limpiarImagen(datos: Uint8Array): Promise<Uint8Array> {
  if (!tipoDeImagen(datos)) throw new ErrorApi(415, 'db', 'P0001', 'FILE_TYPE')
  let salida: Buffer
  try {
    salida = await sharp(datos, { limitInputPixels: MAX_PIXELES, animated: false })
      .rotate()
      .resize({ width: MAX_LADO, height: MAX_LADO, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer()
  } catch {
    throw new ErrorApi(415, 'db', 'P0001', 'INVALID_IMAGE')
  }
  if (salida.length > MAX_BYTES) throw new ErrorApi(413, 'db', 'P0001', 'FILE_TOO_LARGE')
  return new Uint8Array(salida)
}

function ubicar(c: Ctx): { bucket: string; ruta: string } {
  const resto = c.req.path.replace(/^\/api\/archivos\//, '')
  const [bucket, ...partes] = resto.split('/')
  let segmentos: string[]
  try {
    segmentos = partes.map(decodeURIComponent)
  } catch {
    throw new ErrorApi(400, 'db', 'P0001', 'INVALID_INPUT')
  }
  if (!bucket || !BUCKETS.has(bucket) || segmentos.length === 0 || !segmentos.every((s) => SEGMENTO.test(s) && !s.includes('..'))) {
    throw new ErrorApi(400, 'db', 'P0001', 'INVALID_INPUT')
  }
  return { bucket, ruta: segmentos.join('/') }
}

/** /api/archivos/:bucket/:ruta — imágenes guardadas en Postgres, con las políticas RLS de storage. */
export function rutasArchivos({ base }: Deps) {
  const app = new Hono<Env>()

  app.get('/*', async (c) => {
    const s = sesionCompleta(c)
    const { bucket, ruta } = ubicar(c)
    const [f] = await comoUsuario(base, s.userId, (q) =>
      q.query<{ data: Uint8Array; content_type: string; updated_at: Date }>(
        'select data, content_type, updated_at from storage.objects where bucket_id = $1 and name = $2',
        [bucket, ruta],
      ),
    )
    if (!f) throw new ErrorApi(404, 'db', 'P0001', 'NOT_FOUND')
    const etag = `"${new Date(f.updated_at).getTime().toString(36)}-${f.data.length.toString(36)}"`
    const comunes = {
      etag,
      'cache-control': 'private, no-cache',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    }
    if (c.req.header('if-none-match') === etag) return c.body(null, 304, comunes)
    return c.body(new Uint8Array(f.data), 200, { ...comunes, 'content-type': f.content_type })
  })

  app.put(
    '/*',
    bodyLimit({
      maxSize: MAX_BYTES,
      onError: () => {
        throw new ErrorApi(413, 'db', 'P0001', 'FILE_TOO_LARGE')
      },
    }),
    async (c) => {
      const s = sesionCompleta(c)
      const { bucket, ruta } = ubicar(c)
      const datos = new Uint8Array(await c.req.arrayBuffer())
      if (datos.length === 0) throw new ErrorApi(400, 'db', 'P0001', 'INVALID_INPUT')
      if (datos.length > MAX_BYTES) throw new ErrorApi(413, 'db', 'P0001', 'FILE_TOO_LARGE')
      const limpia = await limpiarImagen(datos)
      await comoUsuario(base, s.userId, (q) =>
        q.query(
          `insert into storage.objects (bucket_id, name, owner, data, content_type) values ($1, $2, $3, $4, 'image/webp')
           on conflict (bucket_id, name) do update set data = excluded.data, content_type = excluded.content_type`,
          [bucket, ruta, s.userId, limpia],
        ),
      )
      return c.json({ path: ruta })
    },
  )

  app.delete('/*', async (c) => {
    const s = sesionCompleta(c)
    const { bucket, ruta } = ubicar(c)
    await comoUsuario(base, s.userId, (q) => q.query('delete from storage.objects where bucket_id = $1 and name = $2', [bucket, ruta]))
    return c.json({ ok: true })
  })

  return app
}
