import type { CambioHistorial } from '@/data/api'

/** Nombres que el historial necesita para escribir frases legibles. */
export type NombresHistorial = {
  personaje: (id: string | null | undefined) => string | null
  item: (id: string | null | undefined) => string | null
  habilidad: (id: string | null | undefined) => string | null
  recurso: (key: string) => string
}

export type DetalleCambio = { campo: string; clave?: string; antes: unknown; despues: unknown }
export type CambioLegible = { texto: string; detalles: DetalleCambio[] }

export const CATEGORIAS: Record<string, string> = {
  characters: 'Personaje y recursos',
  holdings: 'Inventario',
  character_skills: 'Habilidades',
  notes: 'Notas',
  relationships: 'Conocidos',
  xp_entries: 'Experiencia',
  mesas: 'Reglas y mesa',
}

const UBICACION: Record<string, string> = { inventario: 'al inventario', baul: 'al baúl', equipado: 'al equipo' }
const ESTADO_PJ: Record<string, string> = {
  pending_review: 'envió el personaje a aprobación',
  approved: 'quedó aprobado',
  changes_requested: 'recibió un pedido de cambios',
  draft: 'volvió a borrador',
}
const IGNORADAS = new Set(['updated_at', 'created_at'])

const esObjeto = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Columnas (y claves de columnas jsonb) que cambiaron, con su valor antes y después. */
export function diferencias(c: CambioHistorial): DetalleCambio[] {
  const antes = c.antes ?? {}
  const despues = c.despues ?? {}
  if (c.op !== 'UPDATE') return []
  const out: DetalleCambio[] = []
  for (const campo of Object.keys(despues)) {
    if (IGNORADAS.has(campo) || igual(antes[campo], despues[campo])) continue
    const a = antes[campo]
    const d = despues[campo]
    if (esObjeto(a) && esObjeto(d)) {
      for (const clave of new Set([...Object.keys(a), ...Object.keys(d)])) {
        if (!igual(a[clave], d[clave])) out.push({ campo, clave, antes: a[clave] ?? null, despues: d[clave] ?? null })
      }
    } else {
      out.push({ campo, antes: a ?? null, despues: d ?? null })
    }
  }
  return out
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0)

/** Frase corta que cuenta qué pasó, como «Mordecai gastó 3 de Maná». */
export function describirCambio(c: CambioHistorial, n: NombresHistorial): CambioLegible {
  const fila = c.despues ?? c.antes ?? {}
  const detalles = diferencias(c)
  const pj = n.personaje(c.character_id) ?? n.personaje(fila.character_id as string) ?? (fila.name as string | undefined) ?? 'Un personaje'
  const item = () => n.item(fila.item_id as string) ?? (fila.custom_name as string | null) ?? 'un objeto'

  switch (c.tabla) {
    case 'characters': {
      if (c.op === 'INSERT') return { texto: `Creó el personaje ${String(fila.name ?? '')}`, detalles }
      if (c.op === 'DELETE') return { texto: `Borró el personaje ${String(fila.name ?? '')}`, detalles }
      const frases: string[] = []
      for (const d of detalles) {
        if (d.campo === 'resource_spent' && d.clave) {
          const delta = num(d.despues) - num(d.antes)
          frases.push(delta >= 0 ? `gastó ${delta} de ${n.recurso(d.clave)}` : `recuperó ${-delta} de ${n.recurso(d.clave)}`)
        } else if (d.campo === 'status' && typeof d.despues === 'string') {
          frases.push(ESTADO_PJ[d.despues] ?? `cambió de estado`)
        } else if (d.campo === 'portrait_path') {
          frases.push('cambió el retrato')
        } else if (d.campo === 'base_stats') {
          if (!frases.includes('cambió estadísticas')) frases.push('cambió estadísticas')
        } else if (d.campo === 'buffs') {
          if (!frases.includes('cambió buffos')) frases.push('cambió buffos')
        } else if (d.campo === 'por_ajustar') {
          frases.push(d.despues ? 'quedó por ajustar' : 'quedó revisado')
        } else if (!frases.includes(`cambió ${d.campo}`)) {
          frases.push(`cambió ${d.campo}`)
        }
      }
      return { texto: `${pj}: ${frases.join(', ') || 'sin cambios visibles'}`, detalles }
    }
    case 'holdings': {
      const cantidad = num(fila.quantity)
      if (c.op === 'INSERT') return { texto: `${pj} recibió ${item()} ×${cantidad}`, detalles }
      if (c.op === 'DELETE') return { texto: `${pj} perdió ${item()} ×${num(c.antes?.quantity)}`, detalles }
      const loc = detalles.find((d) => d.campo === 'location')
      if (loc && typeof loc.despues === 'string') return { texto: `${pj} movió ${item()} ${UBICACION[loc.despues] ?? loc.despues}`, detalles }
      const q = detalles.find((d) => d.campo === 'quantity')
      if (q) return { texto: `${pj}: ${item()} pasa de ${num(q.antes)} a ${num(q.despues)}`, detalles }
      return { texto: `${pj} cambió ${item()}`, detalles }
    }
    case 'character_skills': {
      const h = n.habilidad(fila.skill_id as string) ?? 'una habilidad'
      if (c.op === 'INSERT') return { texto: `${pj} recibió la habilidad ${h}`, detalles }
      if (c.op === 'DELETE') return { texto: `${pj} perdió la habilidad ${h}`, detalles }
      const v = detalles.find((d) => d.campo === 'twenties')
      if (v) return { texto: `${pj}: contador de 20 de ${h} pasa de ${num(v.antes)} a ${num(v.despues)}`, detalles }
      return { texto: `${pj}: cambió la habilidad ${h}`, detalles }
    }
    case 'notes': {
      const t = `«${String(fila.title ?? '')}»`
      return { texto: c.op === 'INSERT' ? `Escribió la nota ${t}` : c.op === 'DELETE' ? `Borró la nota ${t}` : `Editó la nota ${t}`, detalles }
    }
    case 'relationships': {
      const t = String(fila.target_label ?? '')
      return { texto: c.op === 'INSERT' ? `${pj} agregó un conocido: ${t}` : c.op === 'DELETE' ? `${pj} quitó un conocido: ${t}` : `${pj} editó un conocido: ${t}`, detalles }
    }
    case 'xp_entries':
      return { texto: `${num(fila.amount) >= 0 ? '+' : ''}${num(fila.amount)} XP para ${pj}${fila.reason ? `: ${String(fila.reason)}` : ''}`, detalles }
    case 'mesas': {
      const frases: string[] = []
      for (const d of detalles) {
        if (d.campo === 'config' && !frases.includes('cambió las reglas')) frases.push('cambió las reglas')
        else if (d.campo === 'closed_at') frases.push(d.despues ? 'cerró la mesa' : 'abrió la mesa')
        else if (d.campo === 'code') frases.push('generó otro código')
        else if (d.campo === 'master_id') frases.push('cedió la mesa')
      }
      return { texto: frases.join(', ') || 'Cambió la mesa', detalles }
    }
    default:
      return { texto: `${c.op === 'INSERT' ? 'Agregó' : c.op === 'DELETE' ? 'Quitó' : 'Cambió'} ${c.tabla}${pj ? ` de ${pj}` : ''}`, detalles }
  }
}

/** Valor legible para la tabla de detalles. */
export function valorLegible(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
