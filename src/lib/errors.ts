import { AuthError, DbError } from '@/data/db'

/** Mensajes en español para cada clave de error (spec §12). Nunca se muestra el mensaje crudo. */
const MENSAJES: Record<string, string> = {
  // Auth
  INVALID_CREDENTIALS: 'El correo o la contraseña no coinciden.',
  EMAIL_NOT_CONFIRMED: 'Primero verifica tu correo con el código que te enviamos.',
  OTP_INVALID: 'El código no es válido. Revísalo e inténtalo de nuevo.',
  OTP_EXPIRED: 'El código venció. Pide uno nuevo.',
  EMAIL_TAKEN: 'Ya hay una cuenta con ese correo.',
  NICK_TAKEN: 'Ese nick ya está en uso. Prueba con otro.',
  RECOVERY_CODE_INVALID: 'Ese código de respaldo no es válido o ya se usó.',
  LAST_FACTOR: 'No puedes quitar tu único autenticador. Agrega otro primero.',
  WEAK_PASSWORD: 'La contraseña es muy débil. Usa al menos 10 caracteres.',
  NOT_AUTHENTICATED: 'Tu sesión terminó. Entra de nuevo.',
  MFA_REQUIRED: 'Confirma tu código de autenticador para continuar.',
  CURRENT_PASSWORD_INVALID: 'La contraseña actual no es correcta.',
  EMAIL_SEND_FAILED: 'No pudimos enviar el correo. Inténtalo de nuevo en unos minutos.',
  RATE_LIMITED: 'Hiciste demasiados intentos. Espera unos minutos.',
  // RPC
  CODE_NOT_FOUND: 'No hay ninguna mesa con ese código.',
  ALREADY_MEMBER: 'Esa persona ya está en la mesa.',
  USER_NOT_FOUND: 'No encontramos a nadie con ese nick o correo.',
  INVITATION_PENDING: 'Ya hay una invitación pendiente para esa persona.',
  NOT_MASTER: 'Solo el máster puede hacer esto.',
  NOT_MEMBER: 'No eres parte de esta mesa.',
  CONFIG_LOCKED: 'Las reglas quedaron fijas al aprobar el primer personaje.',
  MESA_CERRADA: 'La mesa está cerrada: solo puedes mirar hasta que el máster la abra.',
  NOT_OWNER: 'Solo el máster principal puede hacer esto.',
  CONFIRM_MISMATCH: 'El nombre no coincide con el de la mesa.',
  COMBATE_ACTIVO: 'Ya hay un combate en curso en esta mesa.',
  FALTAN_TIRADAS: 'Todavía falta la iniciativa de alguien.',
  EMPATE_PENDIENTE: 'Hay empates sin resolver: los empatados deben tirar otro d20.',
  DADO_INVALIDO: 'Escribe la tirada como 1d20, 2d4+2 o d6.',
  TIRADA_FUERA_DE_RANGO: 'Ese número no puede salir con esos dados.',
  NO_CONSUMIBLE: 'Este objeto no se puede usar.',
  SIN_DINERO: 'No alcanza el dinero.',
  SIN_CANTIDAD: 'Ya no tiene esa cantidad.',
  DESEQUIPA_PRIMERO: 'Para ofrecer un objeto equipado, primero desequípalo.',
  NO_ES_TU_TURNO: 'Ahora le toca responder a la otra persona.',
  SIN_RECURSO: 'No te alcanza el recurso para pagar el costo.',
  HABILIDAD_PASIVA: 'Las habilidades pasivas no se usan: siempre están encendidas.',
  ELIGE_OBJETIVO: 'Elige a quién afecta.',
  EVOLUCION_CICLO: 'Esa evolución formaría un ciclo: una habilidad no puede evolucionar de sí misma.',
  NO_ES_EVOLUCION: 'Esa habilidad no es una evolución de la que tiene.',
  YA_LA_TIENE: 'Ya tiene esa habilidad.',
  SOLO_LIDER: 'Solo el líder del grupo o el máster pueden hacer esto.',
  SOLO_MASTER_NPC: 'Por los NPC decide el máster.',
  YA_ESTA: 'Ya está en el grupo.',
  PARTICIPACION_100: 'La participación de dueños y socios debe sumar 100 %.',
  NEGOCIO_INACTIVO: 'El negocio no está activo.',
  CIERRE_DESACTUALIZADO: 'Hubo ventas nuevas: vuelve a calcular el cierre.',
  HISTORIAL_CONFLICTO: 'Eso cambió después de este registro. Revisa el conflicto antes de revertir.',
  CONFIG_INVALID: 'La configuración tiene errores. Revisa el resumen.',
  SETUP_PENDING: 'El máster todavía no termina de configurar la mesa.',
  POINTS_INVALID: 'El reparto de puntos no cumple las reglas de la mesa.',
  SLOT_MISMATCH: 'Ese objeto no va en esa ranura.',
  NOT_EQUIPPABLE: 'Ese objeto no se puede equipar.',
  CHEST_DISABLED: 'Esta mesa no usa baúl.',
  INVALID_STATE: 'Esa acción no aplica en el estado actual.',
  INVALID_INPUT: 'Revisa los datos e inténtalo de nuevo.',
  NOT_FOUND: 'No encontramos lo que buscas.',
  CANNOT_REMOVE_SELF: 'No puedes expulsarte de tu propia mesa.',
  CHARACTER_EXISTS: 'Ya tienes un personaje en esta mesa.',
  NOT_ENOUGH: 'No hay tantas unidades para quitar.',
  FORBIDDEN_FIELD: 'Ese dato solo lo puede cambiar el máster.',
  FILE_TOO_LARGE: 'La imagen pesa más de 2 MB.',
  FILE_TYPE: 'Usa una imagen WebP, PNG o JPEG.',
  INVALID_IMAGE: 'El archivo no es una imagen válida o está dañado.',
}

export function codigoDeError(e: unknown): string {
  if (e instanceof AuthError) return e.code
  if (e instanceof DbError) {
    if (e.code === 'P0001') return e.message
    if (e.code === '42501') return 'FORBIDDEN'
    if (e.code === '23505') return 'DUPLICATE'
    return e.code
  }
  if (e instanceof TypeError && /fetch|network/i.test(e.message)) return 'NETWORK'
  return 'UNKNOWN'
}

export function mensajeDeError(e: unknown): string {
  const c = codigoDeError(e)
  if (MENSAJES[c]) return MENSAJES[c]
  if (c === 'FORBIDDEN') return 'No tienes permiso para esto.'
  if (c === 'DUPLICATE') return 'Ya existe un registro igual.'
  if (c === 'NETWORK') return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.'
  if (c === 'UNAVAILABLE') return 'El servidor no responde. Inténtalo de nuevo en un momento.'
  return 'Algo salió mal. Inténtalo de nuevo.'
}
