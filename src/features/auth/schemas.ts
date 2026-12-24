// Validación del registro sin dependencias: así la pantalla de registro carga rápido (spec §11).

export const NICK = /^[A-Za-z0-9_]{3,20}$/
export const nickValido = (nick: string) => NICK.test(nick.trim())

export type DatosRegistro = {
  firstName: string
  lastName: string
  nickname: string
  email: string
  password: string
  privacidad: boolean
}

/** Errores por campo, listos para mostrar; vacío si todo está bien. */
export function validarRegistro(v: DatosRegistro): Record<string, string> {
  const e: Record<string, string> = {}
  const largo = (s: string, max: number) => s.trim().length >= 1 && s.trim().length <= max
  if (!largo(v.firstName, 60)) e.firstName = 'Escribe tu nombre'
  if (!largo(v.lastName, 60)) e.lastName = 'Escribe tu apellido'
  if (!nickValido(v.nickname)) e.nickname = 'Usa de 3 a 20 letras, números o guion bajo'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = 'Escribe un correo válido'
  if (v.password.length < 10) e.password = 'Usa al menos 10 caracteres'
  if (!v.privacidad) e.privacidad = 'Debes aceptar la política de datos'
  return e
}

/** Fuerza de la contraseña de 0 a 4, con su etiqueta. */
export function fuerzaClave(p: string): { nivel: number; texto: string } {
  let n = 0
  if (p.length >= 10) n++
  if (p.length >= 14) n++
  if (/[a-z]/i.test(p) && /\d/.test(p)) n++
  if (/[^a-z0-9]/i.test(p) || (/[a-z]/.test(p) && /[A-Z]/.test(p))) n++
  if (p.length < 10) n = Math.min(n, 1)
  const textos = ['Muy débil', 'Débil', 'Aceptable', 'Buena', 'Fuerte']
  return { nivel: n, texto: textos[n] ?? 'Débil' }
}
