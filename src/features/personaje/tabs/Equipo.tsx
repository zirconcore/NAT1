import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Holding } from '@/data/api'
import { formatoBono } from '@/domain/rules/format'
import { nombreObjetivo } from '@/domain/rules/efectos'
import { formatoMoneda } from '@/domain/rules/moneda'
import { conjuntosCompletos } from '../estado'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError } from '@/ui/form'
import { Icon, iconoRanura } from '@/ui/Icon'
import { StoredImage } from '@/ui/StoredImage'
import { TierBadge } from '@/ui/misc'
import { sectionColors } from '@/ui/tokens'
import type { TabProps } from '../Hoja'

const COLOR = sectionColors.equipo

/** Resumen corto de lo que suma: «+2 CON, +2 RES, +2 SAL». */
const resumen = (config: TabProps['config'], mods: readonly { target: string; value: number }[]) => mods.map((m) => `${formatoBono(m.value)} ${nombreObjetivo(config, m.target)}`).join(', ')

/**
 * Equipamiento como el Excel (objetivo 31): una tarjeta por ranura con su logo, «Ranura: Ítem»,
 * descripción y lo que suma. Al hacer clic, el detalle completo con desequipar o cambiar.
 */
export function TabEquipo({ f, config, refrescar }: TabProps) {
  const db = useDb()
  const [ranura, setRanura] = useState<string | null>(null)
  const { run, busy, error } = useAccion()
  const item = (h: Holding | undefined) => (h ? f.items.find((i) => i.id === h.item_id) : undefined)
  const equipado = (slot: string) => f.holdings.find((h) => h.location === 'equipado' && h.slot === slot)
  const slotActual = config.equipmentSlots.find((s) => s.key === ranura)
  const compatibles = f.holdings.filter((h) => h.location !== 'equipado' && h.item_id && item(h)?.slot === ranura)
  const completos = new Set(conjuntosCompletos(f).map((c) => c.id))
  const equipadosIds = new Set(f.holdings.filter((h) => h.location === 'equipado').map((h) => h.item_id))
  const mover = async (h: Holding, location: string, slot?: string) => {
    const r = await run(() => db.rpc('move_holding', { p_holding: h.id, p_location: location, p_slot: slot ?? null }))
    if (r.ok) {
      await refrescar()
      setRanura(null)
    }
  }
  const actual = ranura ? equipado(ranura) : undefined
  const it = item(actual)
  const conjunto = it?.set_id ? f.conjuntos.find((c) => c.id === it.set_id) : undefined
  const piezas = conjunto ? f.items.filter((i) => i.set_id === conjunto.id && equipadosIds.has(i.id)).length : 0
  const otorga = it ? f.itemSkills.filter((x) => x.item_id === it.id).map((x) => f.skills.find((s) => s.id === x.skill_id)?.name).filter(Boolean) : []
  return (
    <>
      <FormError message={error} />
      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2" aria-label="Ranuras de equipo">
        {config.equipmentSlots.map((s) => {
          const h = equipado(s.key)
          const i = item(h)
          const tier = config.tiers.find((t) => t.key === i?.tier)
          const set = i?.set_id ? f.conjuntos.find((c) => c.id === i.set_id) : undefined
          return (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => setRanura(s.key)}
                data-ranura={s.key}
                className={`flex h-full min-h-24 w-full items-start gap-3 rounded-card border p-3 text-left hover:bg-surface-2 ${i ? 'border-bronce/60 bg-bronce/5' : 'border-dashed border-line bg-surface-1'}`}
              >
                <span className={`grid size-14 flex-none place-items-center overflow-hidden rounded-control border border-line ${i ? '' : 'opacity-40'}`} aria-hidden="true">
                  {s.logo ? <StoredImage bucket="mesa-assets" path={s.logo} alt="" fallback={s.name} shape="square" className="size-14" /> : <Icon name={iconoRanura(s.icon)} color={COLOR} size={28} />}
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-display font-semibold">
                    {s.name}: {i ? i.name : <span className="font-sans text-sm font-normal text-text-muted">vacía</span>}
                  </span>
                  {i ? (
                    <>
                      <span className="flex flex-wrap items-center gap-2">
                        {tier ? <TierBadge name={tier.name} color={tier.color} /> : null}
                        {set ? <span className={`text-[13px] font-semibold ${completos.has(set.id) ? 'text-jade-ink' : 'text-text-muted'}`}>{set.name}{completos.has(set.id) ? ' · completo' : ''}</span> : null}
                      </span>
                      {i.description ? <span className="line-clamp-2 text-[13px] text-text-muted">{i.description}</span> : null}
                      {s.allowsModifiers && i.modifiers.length > 0 ? <span className="text-[13px] font-semibold text-text-soft">{resumen(config, i.modifiers)}</span> : null}
                    </>
                  ) : null}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <Dialog open={ranura !== null} onClose={() => setRanura(null)} title={slotActual ? (it ? `${slotActual.name}: ${it.name}` : `Ranura: ${slotActual.name}`) : 'Ranura'}>
        {ranura ? (
          <div className="flex flex-col gap-3">
            {actual && it ? (
              <section aria-label="Detalle del ítem" className="flex flex-col gap-2 rounded-control border border-line p-3">
                <div className="flex gap-3">
                  <StoredImage bucket="mesa-assets" path={it.image_path} alt={`Imagen de ${it.name}`} fallback={it.name} shape="square" className="size-20 flex-none text-xl" />
                  <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                    <dt className="text-text-muted">Categoría</dt>
                    <dd className="m-0">{config.itemCategories.find((c) => c.key === it.category)?.name ?? it.category}</dd>
                    <dt className="text-text-muted">Tier</dt>
                    <dd className="m-0">{config.tiers.find((t) => t.key === it.tier)?.name ?? it.tier}</dd>
                    <dt className="text-text-muted">Peso</dt>
                    <dd className="m-0">
                      {Number(it.weight)} {config.weightUnit}
                    </dd>
                    {it.value > 0 ? (
                      <>
                        <dt className="text-text-muted">Valor</dt>
                        <dd className="m-0">{formatoMoneda(config, it.value)}</dd>
                      </>
                    ) : null}
                  </dl>
                </div>
                {it.description ? <p className="m-0 whitespace-pre-wrap text-sm text-text-soft">{it.description}</p> : null}
                {it.modifiers.length > 0 ? (
                  <p className="m-0 text-sm">
                    <span className="text-text-muted">Modificadores: </span>
                    {slotActual?.allowsModifiers ? resumen(config, it.modifiers) : `${resumen(config, it.modifiers)} (esta ranura no aplica bonos)`}
                  </p>
                ) : null}
                {otorga.length > 0 ? <p className="m-0 text-sm"><span className="text-text-muted">Habilidades que otorga: </span>{otorga.join(', ')}</p> : null}
                {conjunto ? (
                  <p className="m-0 text-sm">
                    <span className="text-text-muted">Conjunto {conjunto.name}: </span>
                    {piezas} de {conjunto.piece_count} piezas equipadas · bono {resumen(config, conjunto.bonus) || '—'}
                    {completos.has(conjunto.id) ? ' (activo)' : ''}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => void mover(actual, 'inventario')}>
                    Desequipar
                  </Button>
                  {config.modules.chest ? (
                    <Button disabled={busy} onClick={() => void mover(actual, 'baul')}>
                      Al baúl
                    </Button>
                  ) : null}
                </div>
              </section>
            ) : null}
            <h3 className="m-0 text-base font-bold text-text-soft">{actual ? 'Cambiar por' : 'Del inventario'}</h3>
            {compatibles.length === 0 ? <p className="m-0 text-sm text-text-muted">No tienes objetos para esta ranura.</p> : null}
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {compatibles.map((h) => (
                <li key={h.id} className="flex items-center gap-3 rounded-control border border-line p-3">
                  <span>
                    {item(h)?.name} ×{h.quantity}
                    {h.location === 'baul' ? <span className="text-sm text-text-muted"> (baúl)</span> : null}
                  </span>
                  <Button className="ml-auto" variant="primary" color={COLOR} disabled={busy} onClick={() => void mover(h, 'equipado', ranura)}>
                    Equipar<span className="sr-only"> {item(h)?.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Dialog>
    </>
  )
}
