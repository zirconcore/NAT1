import { errorAuth } from '../errores.ts'

type Cubeta = { cuenta: number; vence: number }

/**
 * Límite de intentos en memoria (una sola instancia de la API). Si algún día hay varias
 * réplicas, esto pasa a una tabla; para menos de 50 personas basta con memoria.
 */
export class Limitador {
  private readonly cubetas = new Map<string, Cubeta>()
  private readonly factor: number
  private readonly limpieza: ReturnType<typeof setInterval>

  constructor(opciones: { relajado?: boolean } = {}) {
    this.factor = opciones.relajado ? 100 : 1
    this.limpieza = setInterval(() => this.limpiar(), 60_000)
    this.limpieza.unref()
  }

  /** Cuenta un intento; lanza RATE_LIMITED (429) si pasa de `max` en `ventanaMs`. */
  contar(clave: string, max: number, ventanaMs: number): void {
    const ahora = Date.now()
    const c = this.cubetas.get(clave)
    if (!c || c.vence <= ahora) {
      this.cubetas.set(clave, { cuenta: 1, vence: ahora + ventanaMs })
      return
    }
    c.cuenta += 1
    if (c.cuenta > max * this.factor) throw errorAuth('RATE_LIMITED', 429)
  }

  private limpiar() {
    const ahora = Date.now()
    for (const [k, c] of this.cubetas) if (c.vence <= ahora) this.cubetas.delete(k)
  }

  cerrar() {
    clearInterval(this.limpieza)
  }
}

export const QUINCE_MIN = 15 * 60_000
