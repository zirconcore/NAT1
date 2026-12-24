import { formatoMoneda } from '@/domain/rules/moneda'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useDb } from '@/app/backend-context'
import type { Evento } from '@/data/api'
import { Icon, type IconName } from '@/ui/Icon'
import { useToast } from '@/ui/Toast'
import { nickDe, useMesa, type MesaCtx } from './contexto'

const ICONO: Record<string, { icon: IconName; color: string }> = {
  grant: { icon: 'regalo', color: '#e2b98c' },
  xp: { icon: 'estrella', color: '#f0cb7e' },
  level_up: { icon: 'estrella', color: '#f0cb7e' },
  approval: { icon: 'check', color: '#86dcc0' },
  changes_requested: { icon: 'debilidades', color: '#f5a3c1' },
  submitted: { icon: 'hoja', color: '#f6a983' },
  member_joined: { icon: 'conocidos', color: '#c9b2f5' },
  member_removed: { icon: 'salir', color: '#f49a96' },
  invitation: { icon: 'conocidos', color: '#98c9f6' },
  skill_ready: { icon: 'habilidades', color: '#86d6e4' },
  mission: { icon: 'misiones', color: '#98c9f6' },
}

/** Texto en español de un evento (spec §4.4: registro de la mesa y notificaciones). */
export function textoEvento(e: Evento, ctx: MesaCtx): string {
  const p = e.payload as Record<string, string | number | undefined>
  const quien = String(p.character_name ?? p.nickname ?? nickDe(ctx, e.recipient_id))
  switch (e.kind) {
    case 'member_joined':
      return `${p.nickname ?? 'Alguien'} entró a la mesa`
    case 'member_removed':
      return `${p.nickname ?? 'Alguien'} salió de la mesa`
    case 'invitation':
      return `Invitación enviada a ${nickDe(ctx, e.recipient_id)}`
    case 'grant':
      return `${quien} recibió ${p.summary ?? 'objetos'}`
    case 'xp':
      return `${quien} ganó ${Number(p.amount ?? 0).toLocaleString('es-CO')} XP${p.reason ? ` · ${p.reason}` : ''}`
    case 'level_up':
      return `¡${quien} subió a nivel ${p.level}!`
    case 'approval':
      return `${quien} fue aprobado`
    case 'changes_requested':
      return `El máster pidió cambios en ${quien}`
    case 'submitted':
      return `${quien} se envió a aprobación`
    case 'skill_ready':
      return `${p.skill_name ?? 'Una habilidad'} de ${quien} está lista para mejorar`
    case 'mission':
      return `Nueva misión para ${quien}: ${p.mission_name ?? ''}`
    case 'die_roll': {
      const tiradas = Array.isArray(e.payload.rolls) ? (e.payload.rolls as number[]).join(' + ') : ''
      return `${p.nickname ?? 'Alguien'} tiró ${p.expr ?? 'un dado'} con el dado virtual: ${tiradas}${Number(p.plus ?? 0) ? ` ${Number(p.plus) > 0 ? '+' : '−'} ${Math.abs(Number(p.plus))}` : ''} = ${p.total}${p.motivo ? ` · ${p.motivo}` : ''}`
    }
    case 'effect':
      return `El máster aplicó un efecto a ${quien}${p.label ? ` · ${p.label}` : ''}`
    case 'combat_started':
      return '¡Empieza un combate! Tira tu iniciativa en Turnos'
    case 'combat_round':
      return `Ronda ${p.round} del combate`
    case 'combat_ended':
      return 'Terminó el combate'
    case 'item_used':
      return `${quien} usó ${p.item_name ?? 'un objeto'}`
    case 'money': {
      const n = Number(p.amount ?? 0)
      const texto = ctx.config ? formatoMoneda(ctx.config, Math.abs(n)) : String(Math.abs(n))
      return `${quien} ${n >= 0 ? 'recibió' : 'pagó'} ${texto}${p.reason ? ` · ${p.reason}` : ''}`
    }
    case 'trade_offer':
      return `Oferta de intercambio entre ${p.from_name} y ${p.to_name}`
    case 'trade_done':
      return `Intercambio hecho entre ${p.from_name} y ${p.to_name}`
    case 'trade_rejected':
      return `Intercambio rechazado entre ${p.from_name} y ${p.to_name}`
    case 'skill_used':
      return `${quien} usó ${p.skill_name}: ${p.natural}${Number(p.total) !== Number(p.natural) ? ` (total ${p.total})` : ''} · ${e.payload.activated ? 'se activó' : 'no se activó'}${e.payload.virtual ? ' · dado virtual' : ''}`
    case 'skill_hit':
      return `${p.skill_name} de ${p.character_name} te alcanzó`
    case 'skill_evolved':
      return `${quien}: ${p.from_name} evolucionó a ${p.skill_name}`
    case 'group_invite':
      return `Te invitaron al grupo ${p.group_name}`
    case 'npc_proposed':
      return `Proponen sumar a ${p.npc_name} al grupo ${p.group_name}`
    case 'business_proposed':
      return `${p.character_name} propone el negocio ${p.business_name}`
    case 'business_approved':
      return `El máster aprobó el negocio ${p.business_name}`
    case 'business_rejected':
      return `El máster rechazó el negocio ${p.business_name}`
    case 'business_closed':
      return `Se cerró el periodo de ${p.business_name}`
    case 'mesa_opened':
      return 'El máster abrió la mesa: ya se puede jugar'
    case 'mesa_closed':
      return 'El máster cerró la mesa hasta la próxima sesión'
    case 'master_added':
      return `${nickDe(ctx, e.recipient_id)} ahora es máster`
    case 'master_removed':
      return `${nickDe(ctx, e.recipient_id)} ya no es máster`
    case 'mesa_transferred':
      return `${p.nickname ?? 'El máster'} cedió la mesa a ${nickDe(ctx, e.recipient_id)}`
    default:
      return 'Novedad en la mesa'
  }
}

export function useEventos(limit = 30) {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['events', mesa.id, limit],
    queryFn: () => db.select<Evento>('events', { eq: { mesa_id: mesa.id }, order: [['created_at', 'desc']], limit }),
  })
}

/** Lista de eventos y anuncio aria-live de los nuevos que son para mí. */
export function PanelEventos({ titulo = 'Avisos' }: { titulo?: string }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { anunciar, toast } = useToast()
  const q = useEventos()
  const vistos = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!q.data) return
    if (vistos.current === null) {
      vistos.current = new Set(q.data.map((e) => e.id))
      return
    }
    for (const e of q.data) {
      if (vistos.current.has(e.id)) continue
      vistos.current.add(e.id)
      if (e.recipient_id === ctx.userId && e.actor_id !== ctx.userId) {
        const texto = textoEvento(e, ctx)
        if (e.kind === 'level_up' || e.kind === 'grant' || e.kind === 'approval') toast(texto, 'info')
        else anunciar(texto)
      }
    }
  }, [q.data, ctx, anunciar, toast])
  const sinLeer = q.data?.filter((e) => e.recipient_id === ctx.userId && !e.read_at).length ?? 0
  return (
    <section aria-labelledby="avisos" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Icon name="campana" color="#f0cb7e" />
        <h2 id="avisos" className="m-0 font-display text-lg font-semibold text-ambar-ink">
          {titulo}
        </h2>
        {sinLeer > 0 ? (
          <button
            type="button"
            className="ml-auto min-h-11 rounded-control px-2 text-sm font-semibold text-text-muted hover:bg-surface-2"
            onClick={async () => {
              await db.rpc('mark_events_read', { p_mesa: ctx.mesa.id })
              await qc.invalidateQueries({ queryKey: ['events'] })
            }}
          >
            Marcar {sinLeer} como leídos
          </button>
        ) : null}
      </div>
      {q.data && q.data.length === 0 ? <p className="m-0 text-sm text-text-muted">Sin novedades todavía.</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0" data-eventos>
        {q.data?.map((e) => {
          const i = ICONO[e.kind] ?? { icon: 'campana' as IconName, color: '#b3aaa3' }
          const nuevo = e.recipient_id === ctx.userId && !e.read_at
          return (
            <li key={e.id} className={`flex gap-2.5 rounded-control border p-2.5 text-sm ${nuevo ? 'border-ambar/50 bg-ambar/5' : 'border-line'}`}>
              <Icon name={i.icon} color={i.color} size={18} />
              <div className="min-w-0">
                <p className="m-0 text-text-soft">{textoEvento(e, ctx)}</p>
                <p className="m-0 text-[13px] text-text-muted">
                  {new Date(e.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                  {nuevo ? ' · nuevo' : ''}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
