import * as OTPAuth from 'otpauth'

const PERIODO = 30

export const totpDe = (secret: string, etiqueta: string) =>
  new OTPAuth.TOTP({ issuer: 'Grimorio', label: etiqueta, algorithm: 'SHA1', digits: 6, period: PERIODO, secret: OTPAuth.Secret.fromBase32(secret) })

export const nuevoSecreto = () => new OTPAuth.Secret({ size: 20 }).base32

/**
 * Valida un código con ±1 paso de tolerancia. Devuelve el paso de 30 s que usó, o null.
 * Quien llama guarda ese paso y rechaza cualquier código de un paso igual o anterior.
 */
export function pasoValido(secret: string, codigo: string, ahora = Date.now()): number | null {
  const limpio = codigo.replace(/\s/g, '')
  if (!/^\d{6}$/.test(limpio)) return null
  const delta = totpDe(secret, 'x').validate({ token: limpio, timestamp: ahora, window: 1 })
  if (delta === null) return null
  return Math.floor(ahora / 1000 / PERIODO) + delta
}

export const codigoActual = (secret: string) => totpDe(secret, 'x').generate()
