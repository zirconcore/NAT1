// Interfaz común para Postgres (producción, con `pg`) y PGlite (desarrollo y pruebas).

export type Fila = Record<string, unknown>

export interface Consulta {
  /** Una sentencia con parámetros ligados ($1, $2…). */
  query<T = Fila>(text: string, params?: readonly unknown[]): Promise<T[]>
  /** Varias sentencias sin parámetros (migraciones). */
  exec(text: string): Promise<void>
}

export interface Base extends Consulta {
  /** Corre `fn` en una transacción: COMMIT si termina bien, ROLLBACK si lanza. */
  tx<T>(fn: (q: Consulta) => Promise<T>): Promise<T>
  /** LISTEN en un canal. Devuelve cómo dejar de escuchar. */
  escuchar(canal: string, cb: (payload: string) => void): Promise<() => Promise<void>>
  cerrar(): Promise<void>
}

/** Error de Postgres con su SQLSTATE (23505, 42501, P0001…). */
export type ErrorPg = Error & { code?: string }

/** Tipos que ambos controladores devuelven igual: int8 y numeric como número de JS. */
export const INT8 = 20
export const NUMERIC = 1700
export const aNumero = (v: string) => Number(v)
