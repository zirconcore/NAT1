/**
 * Traduce los errores típicos al abrir Postgres (clave, base que no existe, servicio apagado,
 * permisos) a un mensaje que dice qué revisar. Devuelve null si el error es otro: ese se muestra
 * tal cual. Nunca incluye la contraseña de la URL.
 */
export function explicarErrorDeBase(error: unknown, databaseUrl: string | null): string | null {
  if (!databaseUrl) return null
  const e = error as { code?: string; message?: string; errors?: { code?: string }[] }
  const codigo = e.code ?? e.errors?.[0]?.code
  const original = e.message ? ` (Postgres dijo: ${e.message})` : ''
  const ayudaClave = 'Si la clave tiene @, #, /, : o %, escríbelos como %40, %23, %2F, %3A y %25.'

  let u: URL
  try {
    u = new URL(databaseUrl)
  } catch {
    return `DATABASE_URL no es una dirección válida. Debe verse así: postgresql://postgres:TU_CLAVE@localhost:5432/grimorio. ${ayudaClave}`
  }
  const servidor = `${u.hostname}:${u.port || '5432'}`
  const usuario = decodeURIComponent(u.username) || '(sin usuario)'
  const base = decodeURIComponent(u.pathname.slice(1)) || '(sin base)'

  switch (codigo) {
    case 'ERR_INVALID_URL':
      return `DATABASE_URL no es una dirección válida. ${ayudaClave}`
    case 'ECONNREFUSED':
      return `No hay un Postgres escuchando en ${servidor}. Revisa que el servicio de PostgreSQL esté iniciado (en Windows: Servicios → postgresql-x64-<versión>) y que el puerto de DATABASE_URL sea el suyo (el instalador usa 5432).`
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `No se encontró el servidor «${u.hostname}» de DATABASE_URL. En tu equipo usa localhost.`
    case 'ETIMEDOUT':
      return `Postgres en ${servidor} no respondió a tiempo. Revisa que el servicio esté iniciado y que el firewall no lo bloquee.`
    case '28P01':
      return `Postgres rechazó la contraseña del usuario «${usuario}». Revisa la clave en DATABASE_URL: es la que pusiste al instalar PostgreSQL. ${ayudaClave}`
    case '28000':
      return `El usuario «${usuario}» no puede entrar a Postgres${original}. Usa el usuario postgres que creó el instalador.`
    case '3D000':
      return `La base «${base}» no existe en ${servidor}. Créala vacía (en pgAdmin: clic derecho en Databases → Create → Database…, nombre ${base}) y vuelve a arrancar.`
    case '42501':
      return `El usuario «${usuario}» no tiene permiso para algo que piden las migraciones, como crear los roles anon y authenticated o las extensiones citext y pgcrypto${original}. Usa el usuario postgres que creó el instalador.`
    default:
      return null
  }
}
