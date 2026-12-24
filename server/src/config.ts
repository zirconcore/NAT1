/** Configuración de la API, leída de variables de entorno (ver .env.example). */
export type Config = {
  produccion: boolean
  puerto: number
  /** Postgres de Railway. Sin ella se usa PGlite. */
  databaseUrl: string | null
  /** Carpeta de PGlite; null = en memoria. */
  dataDir: string | null
  /** Secreto que la Pages Function agrega en cada petición. Obligatorio en producción. */
  proxySecret: string | null
  /** Dirección pública del front, para los enlaces de los correos. */
  appUrl: string
  resendApiKey: string | null
  emailFrom: string
  /** Buzón dev y códigos TOTP visibles. Nunca en producción. */
  devTools: boolean
  /** Sirve también el front compilado (pruebas E2E y vista previa local). */
  servirEstaticos: string | null
  /** Límites de intentos por IP y correo; se relajan con DEV_TOOLS para las pruebas. */
  limitesRelajados: boolean
}

export class ConfigError extends Error {}

export function leerConfig(env: Record<string, string | undefined> = process.env): Config {
  const produccion = env.NODE_ENV === 'production'
  const devTools = env.DEV_TOOLS === '1'
  const c: Config = {
    produccion,
    puerto: Number(env.PORT ?? 8787),
    databaseUrl: env.DATABASE_URL || null,
    dataDir: env.DATA_DIR || null,
    proxySecret: env.PROXY_SECRET || null,
    appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    resendApiKey: env.RESEND_API_KEY || null,
    emailFrom: env.EMAIL_FROM || 'Grimorio <no-responder@localhost>',
    devTools,
    servirEstaticos: env.SERVE_STATIC || null,
    limitesRelajados: devTools,
  }
  if (!Number.isInteger(c.puerto) || c.puerto <= 0) throw new ConfigError('PORT no es un número de puerto válido.')
  if (produccion) {
    const faltan: string[] = []
    if (!c.databaseUrl) faltan.push('DATABASE_URL')
    if (!c.proxySecret) faltan.push('PROXY_SECRET')
    if (!c.resendApiKey) faltan.push('RESEND_API_KEY')
    if (!env.EMAIL_FROM) faltan.push('EMAIL_FROM')
    if (!env.APP_URL) faltan.push('APP_URL')
    if (faltan.length > 0) throw new ConfigError(`Faltan variables de entorno en producción: ${faltan.join(', ')}`)
    if ((c.proxySecret ?? '').length < 32) throw new ConfigError('PROXY_SECRET debe tener al menos 32 caracteres.')
    if (devTools) throw new ConfigError('DEV_TOOLS no se puede activar en producción.')
    if (!c.appUrl.startsWith('https://')) throw new ConfigError('APP_URL debe empezar con https:// en producción.')
  }
  return c
}
