import type { AuthPort, Backend, DevTools, Factor, MailboxMessage, Session, StoragePort, TotpEnrollment } from '../backend'
import { AuthError, DbError, type Change, type Db } from '../db'

type Opciones = {
  /** Origen de la API; vacío = el mismo del front (producción y desarrollo). */
  baseUrl?: string
  /** Para las pruebas: un fetch que habla directo con la app del servidor. */
  fetch?: typeof fetch
  /** Al llamar a dev.reset(): por defecto recarga la página. */
  alReiniciar?: () => void
}

type Cuerpo = Record<string, unknown>
type Peticion = { method?: string; json?: unknown; crudo?: Blob }

const enc = (ruta: string) => ruta.split('/').map(encodeURIComponent).join('/')
const dormir = (ms: number, senal: AbortSignal) =>
  new Promise<void>((ok) => {
    const t = setTimeout(ok, ms)
    senal.addEventListener('abort', () => {
      clearTimeout(t)
      ok()
    }, { once: true })
  })

/** Lee un flujo text/event-stream y entrega cada evento con su nombre y datos. */
async function leerEventos(cuerpo: ReadableStream<Uint8Array>, senal: AbortSignal, alEvento: (evento: string, datos: string) => void) {
  const lector = cuerpo.getReader()
  const cancelar = () => void lector.cancel().catch(() => {})
  senal.addEventListener('abort', cancelar, { once: true })
  const dec = new TextDecoder()
  let pendiente = ''
  try {
    for (;;) {
      const { value, done } = await lector.read()
      if (done) return
      pendiente += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let corte = pendiente.indexOf('\n\n')
      while (corte >= 0) {
        const bloque = pendiente.slice(0, corte)
        pendiente = pendiente.slice(corte + 2)
        let evento = 'message'
        const datos: string[] = []
        for (const linea of bloque.split('\n')) {
          if (linea.startsWith('event:')) evento = linea.slice(6).trim()
          else if (linea.startsWith('data:')) datos.push(linea.slice(5).replace(/^ /, ''))
        }
        alEvento(evento, datos.join('\n'))
        corte = pendiente.indexOf('\n\n')
      }
    }
  } finally {
    senal.removeEventListener('abort', cancelar)
  }
}

/** El único adaptador del front: habla con la API de Grimorio por HTTP (mismo origen, cookie httpOnly). */
export async function createHttpBackend(op: Opciones = {}): Promise<Backend> {
  const base = op.baseUrl ?? ''
  const pedirRed: typeof fetch = op.fetch ?? ((...a) => globalThis.fetch(...a))
  let sesion: Session | null = null
  let claveSesion = 'null'
  const oyentes = new Set<(s: Session | null) => void>()

  const fijar = (s: Session | null) => {
    const clave = JSON.stringify(s)
    if (clave === claveSesion) return
    claveSesion = clave
    sesion = s
    oyentes.forEach((cb) => cb(s))
    revisarTiempoReal()
  }

  async function pedir<T = Cuerpo>(ruta: string, p: Peticion = {}): Promise<T> {
    const headers: Record<string, string> = { 'x-grimorio': '1' }
    let body: BodyInit | undefined
    if (p.crudo) {
      body = p.crudo
      headers['content-type'] = p.crudo.type || 'application/octet-stream'
    } else if (p.json !== undefined) {
      body = JSON.stringify(p.json)
      headers['content-type'] = 'application/json'
    }
    const r = await pedirRed(`${base}${ruta}`, { method: p.method ?? (body ? 'POST' : 'GET'), headers, body, credentials: 'same-origin' })
    const texto = await r.text()
    let json: Cuerpo = {}
    try {
      json = texto ? (JSON.parse(texto) as Cuerpo) : {}
    } catch {
      throw new DbError('UNAVAILABLE', `Respuesta inesperada (${r.status})`)
    }
    if (!r.ok) {
      const e = (json.error ?? {}) as { kind?: string; code?: string; message?: string }
      const code = e.code ?? (r.status >= 500 ? 'UNAVAILABLE' : 'UNKNOWN')
      if (r.status === 401 && code === 'NOT_AUTHENTICATED') fijar(null)
      throw e.kind === 'auth' ? new AuthError(code) : new DbError(code, e.message ?? code)
    }
    if ('session' in json) fijar((json.session as Session | null) ?? null)
    return json as T
  }

  // ── Tiempo real: un solo flujo SSE por pestaña, repartido por tabla ──────
  const porTabla = new Map<string, Set<(c: Change) => void>>()
  let flujo: { control: AbortController; usuario: string } | null = null

  const emitir = (c: Change) => {
    if (c.table === '*') porTabla.forEach((cbs) => cbs.forEach((cb) => cb(c)))
    else porTabla.get(c.table)?.forEach((cb) => cb(c))
  }

  async function escuchar(control: AbortController) {
    let espera = 1_000
    let primera = true
    while (!control.signal.aborted) {
      try {
        const r = await pedirRed(`${base}/api/tiempo-real`, { headers: { accept: 'text/event-stream' }, credentials: 'same-origin', signal: control.signal })
        if (r.status === 401) {
          await refrescar().catch(() => {})
          return
        }
        if (!r.ok || !r.body) throw new Error(`tiempo real: ${r.status}`)
        // Al reconectar se pudieron perder avisos: que todo se vuelva a consultar.
        if (!primera) emitir({ table: '*', type: 'RESYNC', id: null })
        primera = false
        espera = 1_000
        await leerEventos(r.body, control.signal, (evento, datos) => {
          if (evento === 'cambio') emitir(JSON.parse(datos) as Change)
        })
      } catch {
        /* se reintenta abajo */
      }
      if (control.signal.aborted) return
      await dormir(espera, control.signal)
      espera = Math.min(espera * 2, 30_000)
    }
  }

  function revisarTiempoReal() {
    const usuario = sesion && !sesion.mfaPending && !sesion.recovery ? sesion.user.id : null
    const debe = usuario !== null && porTabla.size > 0
    if (flujo && (!debe || flujo.usuario !== usuario)) {
      flujo.control.abort()
      flujo = null
    }
    if (debe && !flujo && usuario) {
      const control = new AbortController()
      flujo = { control, usuario }
      void escuchar(control)
    }
  }

  const db: Db = {
    select: async (table, query) => (await pedir<{ data: never[] }>('/api/db', { json: { op: 'select', table, query } })).data,
    insert: async (table, rows) => (await pedir<{ data: never[] }>('/api/db', { json: { op: 'insert', table, rows } })).data,
    update: async (table, match, patch) => (await pedir<{ data: never[] }>('/api/db', { json: { op: 'update', table, match, patch } })).data,
    remove: async (table, match) => {
      await pedir('/api/db', { json: { op: 'delete', table, match } })
    },
    rpc: async (fn, args) => (await pedir<{ data: never }>('/api/db', { json: { op: 'rpc', fn, args: args ?? {} } })).data,
    subscribe: ({ table }, cb) => {
      const cbs = porTabla.get(table) ?? new Set()
      cbs.add(cb)
      porTabla.set(table, cbs)
      revisarTiempoReal()
      return () => {
        cbs.delete(cb)
        if (cbs.size === 0) porTabla.delete(table)
        revisarTiempoReal()
      }
    },
  }

  const refrescar = async () => {
    const r = await pedir<{ session: Session | null; dev: boolean }>('/api/auth/sesion')
    return r
  }

  const auth: AuthPort = {
    getSession: () => sesion,
    onChange: (cb) => {
      oyentes.add(cb)
      return () => oyentes.delete(cb)
    },
    signUp: async (i) => {
      await pedir('/api/auth/registro', { json: i })
    },
    verifyEmail: async (email, code) => {
      await pedir('/api/auth/verificar-correo', { json: { email, code } })
    },
    resendEmail: async (email) => {
      await pedir('/api/auth/reenviar-correo', { json: { email } })
    },
    signIn: async (email, password) => {
      await pedir('/api/auth/entrar', { json: { email, password } })
    },
    challengeTotp: async (code) => {
      await pedir('/api/auth/2fa/desafio', { json: { code } })
    },
    redeemRecoveryCode: async (code) => {
      await pedir('/api/auth/2fa/respaldo', { json: { code } })
    },
    enrollTotp: (name) => pedir<TotpEnrollment>('/api/auth/2fa/inscribir', { json: name ? { name } : {} }),
    verifyTotpEnrollment: async (factorId, code) => {
      await pedir('/api/auth/2fa/confirmar', { json: { factorId, code } })
    },
    listFactors: async () => (await pedir<{ factors: Factor[] }>('/api/auth/2fa/factores')).factors,
    removeFactor: async (id) => {
      await pedir(`/api/auth/2fa/factores/${encodeURIComponent(id)}`, { method: 'DELETE' })
    },
    disableTotp: async (code) => {
      await pedir('/api/auth/2fa/desactivar', { json: { code } })
    },
    requestPasswordReset: async (email) => {
      await pedir('/api/auth/recuperar', { json: { email } })
    },
    startRecovery: async (url) => {
      const token = /[#?&]token=([0-9a-f]{64})/.exec(url)?.[1]
      if (!token) return false
      try {
        await pedir('/api/auth/recuperar/abrir', { json: { token } })
        return true
      } catch (e) {
        if (e instanceof AuthError) return false
        throw e
      }
    },
    updatePassword: async (password, currentPassword) => {
      await pedir('/api/auth/clave', { json: { password, ...(currentPassword ? { currentPassword } : {}) } })
    },
    requestEmailChange: async (newEmail, password) => {
      await pedir('/api/auth/correo', { json: { newEmail, password } })
    },
    verifyEmailChange: async (newEmail, code) => {
      await pedir('/api/auth/correo/confirmar', { json: { newEmail, code } })
    },
    signOut: async () => {
      try {
        await pedir('/api/auth/salir', { json: {} })
      } finally {
        fijar(null)
      }
    },
    deleteAccount: async (password) => {
      await pedir('/api/auth/cuenta/borrar', { json: { password } })
    },
  }

  const storage: StoragePort = {
    async upload(bucket, path, blob) {
      const r = await pedir<{ path: string }>(`/api/archivos/${bucket}/${enc(path)}`, { method: 'PUT', crudo: blob })
      return r.path
    },
    url: async (bucket, path) => `${base}/api/archivos/${bucket}/${enc(path)}`,
    async remove(bucket, path) {
      await pedir(`/api/archivos/${bucket}/${enc(path)}`, { method: 'DELETE' })
    },
  }

  const inicial = await refrescar()

  const dev: DevTools | null = inicial.dev
    ? {
        mailbox: async () => (await pedir<{ messages: MailboxMessage[] }>('/api/dev/buzon')).messages,
        clearMailbox: async () => {
          await pedir('/api/dev/buzon', { method: 'DELETE' })
        },
        onMailbox: (cb) => {
          // El buzón vive en la API: se revisa cada 1,5 s mientras alguien lo mire.
          let ultimo = ''
          const t = setInterval(async () => {
            try {
              const m = await dev?.mailbox()
              const firma = `${m?.length ?? 0}:${m?.[0]?.id ?? ''}`
              if (firma !== ultimo) {
                ultimo = firma
                cb()
              }
            } catch {
              /* la API se reinició; se intenta en la próxima vuelta */
            }
          }, 1_500)
          return () => clearInterval(t)
        },
        totpCodes: async () => (await pedir<{ codes: { email: string; nickname: string; code: string }[] }>('/api/dev/totp')).codes,
        reset: async () => {
          await pedir('/api/dev/reiniciar', { json: {} })
          fijar(null)
          ;(op.alReiniciar ?? (() => window.location.assign('/')))()
        },
      }
    : null

  return { db, auth, storage, dev }
}
