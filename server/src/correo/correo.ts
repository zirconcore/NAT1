import { randomUUID } from 'node:crypto'

export type Mensaje = { para: string; asunto: string; texto: string; html: string }

export interface Correo {
  enviar(m: Mensaje): Promise<void>
}

export type MensajeDev = { id: string; channel: 'email'; to: string; subject: string; body: string; createdAt: string }

/** Desarrollo y pruebas: los correos quedan en memoria y se ven en el Buzón dev. */
export class BuzonDev implements Correo {
  private mensajes: MensajeDev[] = []
  async enviar(m: Mensaje) {
    this.mensajes.unshift({ id: randomUUID(), channel: 'email', to: m.para, subject: m.asunto, body: m.texto, createdAt: new Date().toISOString() })
    this.mensajes = this.mensajes.slice(0, 100)
  }
  listar(): MensajeDev[] {
    return this.mensajes.slice(0, 50)
  }
  vaciar() {
    this.mensajes = []
  }
}

export class ErrorCorreo extends Error {}

/** Producción: Resend por HTTPS (Railway bloquea SMTP en los planes Free y Hobby). */
export function correoResend(apiKey: string, remitente: string, fetchFn: typeof fetch = fetch): Correo {
  return {
    async enviar(m) {
      const r = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: remitente, to: [m.para], subject: m.asunto, text: m.texto, html: m.html }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!r.ok) {
        const detalle = await r.text().catch(() => '')
        console.error(`[correo] Resend respondió ${r.status}: ${detalle.slice(0, 300)}`)
        throw new ErrorCorreo(`Resend ${r.status}`)
      }
    },
  }
}
