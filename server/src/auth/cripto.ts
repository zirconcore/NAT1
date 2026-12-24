import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

// Contraseñas con scrypt (memoria dura: N=2^15, r=8 → 32 MiB por intento). Formato guardado:
// scrypt$N$r$p$sal$hash, en base64url, para poder subir el costo más adelante sin migrar.
const N = 2 ** 15
const R = 8
const P = 1
const LARGO = 32

function derivar(clave: string, sal: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  const opciones: ScryptOptions = { N: n, r, p, maxmem: 128 * n * r * p * 2 }
  return new Promise((ok, mal) => scrypt(clave.normalize('NFKC'), sal, LARGO, opciones, (e, k) => (e ? mal(e) : ok(k))))
}

export async function hashClave(clave: string): Promise<string> {
  const sal = randomBytes(16)
  const k = await derivar(clave, sal, N, R, P)
  return ['scrypt', N, R, P, sal.toString('base64url'), k.toString('base64url')].join('$')
}

export async function verificarClave(clave: string, guardado: string): Promise<boolean> {
  const [alg, n, r, p, sal, hash] = guardado.split('$')
  if (alg !== 'scrypt' || !n || !r || !p || !sal || !hash) return false
  const esperado = Buffer.from(hash, 'base64url')
  const k = await derivar(clave, Buffer.from(sal, 'base64url'), Number(n), Number(r), Number(p))
  return k.length === esperado.length && timingSafeEqual(k, esperado)
}

/** Para comparar contra algo cuando el correo no existe y no delatarlo por el tiempo de respuesta. */
let hashFalso: Promise<string> | null = null
export const hashDeRelleno = () => (hashFalso ??= hashClave('clave-de-relleno-para-tiempos'))

export const sha256 = (texto: string) => createHash('sha256').update(texto).digest('hex')

/** Token aleatorio de 32 bytes en hexadecimal (cookies y enlaces). */
export const tokenAleatorio = () => randomBytes(32).toString('hex')

/** Código de 6 dígitos uniforme. */
export const codigo6 = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

/** Compara dos textos en tiempo constante. */
export function iguales(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
