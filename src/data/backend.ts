import type { Db } from './db'
import { createHttpBackend } from './http/backend-http'

/** Estado de la sesión que la app necesita para decidir a qué pantalla ir (spec §6). */
export type SessionUser = {
  id: string
  email: string
}
export type Session = {
  user: SessionUser
  /** Pasó la contraseña y falta el código del autenticador (solo cuentas con 2FA). */
  mfaPending: boolean
  /** Tiene al menos un autenticador TOTP verificado (2FA activo). */
  hasTotp: boolean
  /** Sesión abierta desde el enlace de recuperación: solo sirve para cambiar la contraseña. */
  recovery: boolean
}

export type SignUpInput = {
  email: string
  password: string
  firstName: string
  lastName: string
  nickname: string
  acceptPrivacy: true
}

export type TotpEnrollment = { factorId: string; secret: string; uri: string }
export type Factor = { id: string; name: string; createdAt: string }

export interface AuthPort {
  getSession(): Session | null
  onChange(cb: (s: Session | null) => void): () => void
  signUp(input: SignUpInput): Promise<void>
  verifyEmail(email: string, code: string): Promise<void>
  resendEmail(email: string): Promise<void>
  signIn(email: string, password: string): Promise<void>
  /** Código del autenticador tras la contraseña (o antes de cambiarla al recuperar). */
  challengeTotp(code: string): Promise<void>
  /** Usa un código de respaldo en lugar del autenticador: entra y desactiva el 2FA. */
  redeemRecoveryCode(code: string): Promise<void>
  enrollTotp(name?: string): Promise<TotpEnrollment>
  verifyTotpEnrollment(factorId: string, code: string): Promise<void>
  listFactors(): Promise<Factor[]>
  removeFactor(id: string): Promise<void>
  /** Apaga el 2FA con un código vigente del autenticador. */
  disableTotp(code: string): Promise<void>
  requestPasswordReset(email: string): Promise<void>
  /** Abre la sesión de recuperación desde el enlace del correo (#token=…). */
  startRecovery(url: string): Promise<boolean>
  /** Cambia la contraseña. Fuera de la recuperación pide la actual. */
  updatePassword(password: string, currentPassword?: string): Promise<void>
  requestEmailChange(newEmail: string, password: string): Promise<void>
  verifyEmailChange(newEmail: string, code: string): Promise<void>
  signOut(): Promise<void>
  deleteAccount(password: string): Promise<void>
}

export interface StoragePort {
  upload(bucket: string, path: string, blob: Blob): Promise<string>
  url(bucket: string, path: string): Promise<string>
  remove(bucket: string, path: string): Promise<void>
}

export type MailboxMessage = {
  id: string
  channel: 'email'
  to: string
  subject: string
  body: string
  createdAt: string
}

/** Solo en desarrollo (DEV_TOOLS=1 en la API): lo que en producción llegaría por correo, y ayudas para probar. */
export interface DevTools {
  mailbox(): Promise<MailboxMessage[]>
  clearMailbox(): Promise<void>
  onMailbox(cb: () => void): () => void
  /** Código TOTP vigente de cada cuenta (para probar sin app autenticadora). */
  totpCodes(): Promise<{ email: string; nickname: string; code: string }[]>
  reset(): Promise<void>
}

export type Backend = {
  /** Base de datos con los permisos de la sesión actual (anon si no hay sesión). */
  db: Db
  auth: AuthPort
  storage: StoragePort
  dev: DevTools | null
}

/** Conecta con la API (mismo origen: /api, servida por la Pages Function o por Vite en local). */
export async function createBackend(): Promise<Backend> {
  return createHttpBackend()
}
