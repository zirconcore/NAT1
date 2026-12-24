import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { Base } from '../db/base.ts'
import { sesionCompleta, type Deps, type Env } from '../tipos.ts'

/** Lo que llega por NOTIFY desde app_meta.avisar_cambio() (db/migrations/0006). */
type AvisoBase = { table: string; type: string; id: string | null; mesa: string | null; user: string | null }
/** Lo que recibe el navegador: sin datos de la fila, solo qué tabla volver a consultar. */
export type Aviso = { table: string; type: string; id: string | null }

type Conexion = { enviar: (a: Aviso) => void; cerrar: () => void }

/**
 * Reparte los avisos de la base entre las conexiones abiertas: cada persona solo recibe los
 * de las mesas donde está y los que la afectan a ella.
 */
export class Hub {
  private readonly base: Base
  private readonly conexiones = new Map<string, Set<Conexion>>()
  private readonly miembros = new Map<string, { usuarios: Set<string>; vence: number }>()
  private dejar: (() => Promise<void>) | null = null

  constructor(base: Base) {
    this.base = base
  }

  async iniciar() {
    this.dejar = await this.base.escuchar('grimorio_cambios', (p) => {
      this.recibir(p).catch((e) => console.error('[tiempo real] no se pudo repartir un aviso', e))
    })
  }

  conectar(userId: string, conexion: Conexion): () => void {
    const propias = this.conexiones.get(userId) ?? new Set<Conexion>()
    propias.add(conexion)
    this.conexiones.set(userId, propias)
    return () => {
      propias.delete(conexion)
      if (propias.size === 0) this.conexiones.delete(userId)
    }
  }

  get abiertas() {
    let n = 0
    for (const s of this.conexiones.values()) n += s.size
    return n
  }

  private async miembrosDe(mesa: string): Promise<Set<string>> {
    const guardado = this.miembros.get(mesa)
    if (guardado && guardado.vence > Date.now()) return guardado.usuarios
    const filas = await this.base.query<{ user_id: string }>('select user_id from public.mesa_members where mesa_id = $1', [mesa])
    const usuarios = new Set(filas.map((f) => f.user_id))
    this.miembros.set(mesa, { usuarios, vence: Date.now() + 30_000 })
    return usuarios
  }

  private async recibir(payload: string) {
    if (this.conexiones.size === 0) return
    const a = JSON.parse(payload) as AvisoBase
    const aviso: Aviso = { table: a.table, type: a.type, id: a.id }
    if (a.table === '*') {
      for (const propias of this.conexiones.values()) for (const c of propias) c.enviar(aviso)
      return
    }
    const destino = new Set<string>()
    if (a.user) destino.add(a.user)
    if (a.mesa) {
      if (a.table === 'mesa_members' || a.table === 'mesas') this.miembros.delete(a.mesa)
      for (const u of await this.miembrosDe(a.mesa)) destino.add(u)
    } else if (a.table === 'profiles' && a.user) {
      const filas = await this.base.query<{ user_id: string }>(
        `select distinct b.user_id from public.mesa_members a join public.mesa_members b on b.mesa_id = a.mesa_id where a.user_id = $1`,
        [a.user],
      )
      for (const f of filas) destino.add(f.user_id)
    }
    for (const u of destino) for (const c of this.conexiones.get(u) ?? []) c.enviar(aviso)
  }

  async cerrar() {
    for (const propias of this.conexiones.values()) for (const c of propias) c.cerrar()
    this.conexiones.clear()
    await this.dejar?.()
  }
}

/** GET /api/tiempo-real: Server-Sent Events con un ping cada `latidoMs` para que nada corte la conexión. */
export function rutasTiempoReal({ base }: Deps, hub: Hub, latidoMs = 25_000) {
  const app = new Hono<Env>()
  app.get('/', (c) => {
    const s = sesionCompleta(c)
    c.header('cache-control', 'no-store')
    c.header('x-accel-buffering', 'no')
    return streamSSE(c, async (stream) => {
      let abierta = true
      let despertar: () => void = () => {}
      const cerrar = () => {
        abierta = false
        despertar()
      }
      stream.onAbort(cerrar)
      const quitar = hub.conectar(s.userId, {
        enviar: (a) => {
          if (abierta) stream.writeSSE({ event: 'cambio', data: JSON.stringify(a) }).catch(cerrar)
        },
        cerrar,
      })
      try {
        await stream.writeSSE({ event: 'listo', data: '' })
        while (abierta) {
          await new Promise<void>((ok) => {
            const t = setTimeout(ok, latidoMs)
            despertar = () => {
              clearTimeout(t)
              ok()
            }
          })
          if (!abierta) break
          // Si la sesión se cerró o venció, se corta la conexión.
          const [vigente] = await base.query('select 1 from auth.sessions where id = $1 and expires_at > now()', [s.id])
          if (!vigente) break
          await stream.writeSSE({ event: 'ping', data: '' })
        }
      } catch {
        /* el navegador se fue */
      } finally {
        quitar()
      }
    })
  })
  return app
}
