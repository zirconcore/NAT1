import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Holding, Intercambio, Item, LadoIntercambio, Personaje } from '@/data/api'
import type { TemplateConfig } from '@/domain/rules/config'
import { formatoMoneda } from '@/domain/rules/moneda'
import { CampoMoneda } from '@/features/dinero/Dinero'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, SelectField, TextField } from '@/ui/form'
import { Badge } from '@/ui/misc'
import { useToast } from '@/ui/Toast'

type Pila = { holding_id: string; item_id: string | null; name: string; qty: number }
type Elegidos = Record<string, number>

/** Intercambios pendientes y recientes de un personaje (objetivo 23). */
export function useIntercambios(characterId: string) {
  const db = useDb()
  const { mesa } = useMesa()
  return useQuery({
    queryKey: ['trades', mesa.id, characterId],
    meta: { tables: ['trades'] },
    queryFn: async () => {
      const [de, para] = await Promise.all([
        db.select<Intercambio>('trades', { eq: { from_character: characterId }, order: [['updated_at', 'desc']], limit: 20 }),
        db.select<Intercambio>('trades', { eq: { to_character: characterId }, order: [['updated_at', 'desc']], limit: 20 }),
      ])
      return [...de, ...para].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    },
  })
}

function resumenLado(config: TemplateConfig, l: LadoIntercambio): string {
  const partes = l.items.map((i) => `${i.name} ×${i.qty}`)
  if (l.money > 0) partes.push(formatoMoneda(config, l.money))
  return partes.join(', ') || 'nada'
}

const ESTADO: Record<Intercambio['status'], { texto: string; color: string }> = {
  pendiente: { texto: 'Pendiente', color: '#f0cb7e' },
  aceptado: { texto: 'Aceptado', color: '#86dcc0' },
  rechazado: { texto: 'Rechazado', color: '#f49a96' },
  cancelado: { texto: 'Cancelado', color: '#b3aaa3' },
}

/** Lista de intercambios con Aceptar, Rechazar, Contraofertar y Cancelar según a quién le toca. */
export function ListaIntercambios({ config, pj, otros, holdings, items }: { config: TemplateConfig; pj: Personaje; otros: readonly { id: string; name: string }[]; holdings: readonly Holding[]; items: readonly Item[] }) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const ctx = useMesa()
  const q = useIntercambios(pj.id)
  const accion = useAccion()
  const [contra, setContra] = useState<Intercambio | null>(null)
  const nombre = (id: string) => (id === pj.id ? pj.name : (otros.find((o) => o.id === id)?.name ?? 'Otro personaje'))
  const esDueno = pj.user_id === ctx.userId
  const hacer = async (fn: string, t: Intercambio, ok: string) => {
    const r = await accion.run(() => db.rpc(fn, { p_trade: t.id }))
    if (r.ok) {
      await qc.invalidateQueries()
      toast(ok)
    }
  }
  const lista = q.data ?? []
  if (lista.length === 0) return <p className="m-0 text-sm text-text-muted">Sin intercambios todavía.</p>
  return (
    <>
      <FormError message={accion.error} />
      <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Intercambios">
        {lista.map((t) => {
          const yo = t.from_character === pj.id ? 'from' : 'to'
          const meToca = esDueno && t.status === 'pendiente' && t.turn === yo
          const ofreciYo = esDueno && t.status === 'pendiente' && t.turn !== yo
          const e = ESTADO[t.status]
          return (
            <li key={t.id} data-intercambio={t.status} className="rounded-card border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {nombre(t.from_character)} ↔ {nombre(t.to_character)}
                </span>
                <Badge color={e.color}>{e.texto}</Badge>
                {t.history.length > 0 ? <span className="text-sm text-text-muted">{t.history.length} contraoferta(s)</span> : null}
              </div>
              <dl className="m-0 mt-2 grid gap-1 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-text-muted">{nombre(t.from_character)} da</dt>
                  <dd className="m-0">{resumenLado(config, t.give)}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">{nombre(t.to_character)} da</dt>
                  <dd className="m-0">{resumenLado(config, t.ask)}</dd>
                </div>
              </dl>
              {t.note ? <p className="m-0 mt-1 text-sm text-text-soft">«{t.note}»</p> : null}
              {meToca || ofreciYo ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {meToca ? (
                    <>
                      <Button variant="primary" color="#86dcc0" disabled={accion.busy} onClick={() => void hacer('accept_trade', t, 'Intercambio hecho.')}>
                        Aceptar
                      </Button>
                      <Button disabled={accion.busy} onClick={() => setContra(t)}>
                        Contraofertar
                      </Button>
                      <Button disabled={accion.busy} onClick={() => void hacer('reject_trade', t, 'Intercambio rechazado.')}>
                        Rechazar
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="self-center text-sm text-text-muted">Esperando respuesta de {nombre(yo === 'from' ? t.to_character : t.from_character)}.</span>
                      <Button disabled={accion.busy} onClick={() => void hacer('cancel_trade', t, 'Oferta cancelada.')}>
                        Cancelar oferta
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {contra ? <FormularioIntercambio config={config} pj={pj} otros={otros} holdings={holdings} items={items} contra={contra} cerrar={() => setContra(null)} /> : null}
    </>
  )
}

/** Lo que tiene el otro personaje para intercambiar (la base solo muestra lo que no está equipado). */
function useInventarioDe(characterId: string) {
  const db = useDb()
  return useQuery({
    queryKey: ['trade_inventory', characterId],
    enabled: Boolean(characterId),
    meta: { tables: ['holdings'] },
    queryFn: () => db.rpc<(Pila & { image_path: string | null })[]>('trade_inventory', { p_character: characterId }),
  })
}

function ElegirPilas({ titulo, pilas, elegidos, onChange }: { titulo: string; pilas: readonly Pila[]; elegidos: Elegidos; onChange: (e: Elegidos) => void }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-1 font-semibold">{titulo}</legend>
      {pilas.length === 0 ? <p className="m-0 text-sm text-text-muted">Nada para intercambiar.</p> : null}
      {pilas.map((p) => (
        <TextField
          key={p.holding_id}
          label={`${p.name} (tiene ${p.qty})`}
          type="number"
          inputMode="numeric"
          min={0}
          max={p.qty}
          value={elegidos[p.holding_id] ? String(elegidos[p.holding_id]) : ''}
          placeholder="0"
          onChange={(e) => onChange({ ...elegidos, [p.holding_id]: Math.min(p.qty, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })}
        />
      ))}
    </fieldset>
  )
}

const aLado = (elegidos: Elegidos, money: number) => ({
  money,
  items: Object.entries(elegidos)
    .filter(([, n]) => n > 0)
    .map(([holding_id, qty]) => ({ holding_id, qty })),
})
const desdeLado = (l: LadoIntercambio): Elegidos => Object.fromEntries(l.items.map((i) => [i.holding_id, i.qty]))

/**
 * Formulario de dos columnas: a la izquierda lo que das (ítems y dinero), a la derecha lo que
 * pides. Regalo = no pides nada; venta = pides dinero; trueque = pides ítems. En una
 * contraoferta se parte de la oferta anterior.
 */
export function FormularioIntercambio({
  config,
  pj,
  otros,
  holdings,
  items,
  contra,
  cerrar,
}: {
  config: TemplateConfig
  pj: Personaje
  otros: readonly { id: string; name: string }[]
  holdings: readonly Holding[]
  items: readonly Item[]
  contra?: Intercambio
  cerrar: () => void
}) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const soyFrom = contra ? contra.from_character === pj.id : true
  const [otro, setOtro] = useState(contra ? (soyFrom ? contra.to_character : contra.from_character) : (otros[0]?.id ?? ''))
  // Mis listas y las del otro, siempre desde mi lado; al enviar se pasan a «from da» y «to da».
  const [doy, setDoy] = useState<Elegidos>(() => (contra ? desdeLado(soyFrom ? contra.give : contra.ask) : {}))
  const [pido, setPido] = useState<Elegidos>(() => (contra ? desdeLado(soyFrom ? contra.ask : contra.give) : {}))
  const [dineroDoy, setDineroDoy] = useState(contra ? (soyFrom ? contra.give.money : contra.ask.money) : 0)
  const [dineroPido, setDineroPido] = useState(contra ? (soyFrom ? contra.ask.money : contra.give.money) : 0)
  const [nota, setNota] = useState('')
  const suyo = useInventarioDe(otro)
  const mias: Pila[] = holdings
    .filter((h) => h.location !== 'equipado')
    .map((h) => ({ holding_id: h.id, item_id: h.item_id, name: items.find((i) => i.id === h.item_id)?.name ?? h.custom_name ?? 'Objeto', qty: h.quantity }))
  const vacio = aLado(doy, dineroDoy).items.length + aLado(pido, dineroPido).items.length === 0 && dineroDoy === 0 && dineroPido === 0
  const tipo = aLado(pido, 0).items.length > 0 ? 'Trueque' : dineroPido > 0 ? 'Venta' : 'Regalo'
  return (
    <Dialog open onClose={cerrar} title={contra ? 'Contraoferta' : 'Intercambiar'}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const mio = aLado(doy, dineroDoy)
          const suyoLado = aLado(pido, dineroPido)
          const r = await accion.run(() =>
            contra
              ? db.rpc('counter_trade', { p_trade: contra.id, p_give: soyFrom ? mio : suyoLado, p_ask: soyFrom ? suyoLado : mio, p_note: nota })
              : db.rpc('propose_trade', { p_from: pj.id, p_to: otro, p_give: mio, p_ask: suyoLado, p_note: nota }),
          )
          if (r.ok) {
            await qc.invalidateQueries()
            toast(contra ? 'Contraoferta enviada.' : 'Oferta enviada.')
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        {!contra ? (
          <SelectField label="Con quién" value={otro} onChange={(e) => {
            setOtro(e.target.value)
            setPido({})
          }} options={otros.map((o) => ({ value: o.id, label: o.name }))} />
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3 rounded-control border border-line p-3">
            <ElegirPilas titulo="Lo que das" pilas={mias} elegidos={doy} onChange={setDoy} />
            <CampoMoneda config={config} label="Dinero que das" valor={dineroDoy} onChange={setDineroDoy} hint={`Tienes ${formatoMoneda(config, pj.money)}`} />
          </div>
          <div className="flex min-w-0 flex-col gap-3 rounded-control border border-line p-3">
            <ElegirPilas titulo="Lo que pides" pilas={suyo.data ?? []} elegidos={pido} onChange={setPido} />
            <CampoMoneda config={config} label="Dinero que pides" valor={dineroPido} onChange={setDineroPido} />
          </div>
        </div>
        <TextField label="Mensaje (opcional)" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
        <p className="m-0 text-sm text-text-muted" aria-live="polite">
          {vacio ? 'Elige algo para dar o pedir.' : `Tipo: ${tipo}.`}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={accion.busy || vacio || !otro}>
            {contra ? 'Enviar contraoferta' : 'Enviar oferta'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
