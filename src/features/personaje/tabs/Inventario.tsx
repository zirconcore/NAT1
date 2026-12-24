import { useLayoutEffect, useRef, useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Holding, Item, MiembroGrupo, Ubicacion } from '@/data/api'
import { tiradasNecesarias } from '@/domain/rules/efectos'
import { formatoMoneda } from '@/domain/rules/moneda'
import { CampoMoneda, Saldo } from '@/features/dinero/Dinero'
import { CampoTirada } from '@/features/efectos/EditorEfecto'
import { FormularioItem } from '@/features/glosarios/Items'
import { useFilas } from '@/features/glosarios/comun'
import { FormularioIntercambio, ListaIntercambios } from '@/features/intercambios/Intercambios'
import { Combobox } from '@/ui/Combobox'
import { StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'
import { describirEfecto } from '@/domain/rules/efectos'
import { formatoNumero } from '@/domain/rules/format'
import { pesoTotal } from '@/domain/rules/inventario'
import { useMesa } from '@/features/mesa/contexto'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, SelectField, TextArea, TextField } from '@/ui/form'
import { SectionPanel } from '@/ui/SectionPanel'
import { TierBadge } from '@/ui/misc'
import { dur, Flip, gsap } from '@/ui/motion'
import { sectionColors } from '@/ui/tokens'
import type { TabProps } from '../Hoja'

const COLOR = sectionColors.inventario

function ObjetoSuelto({ inicial, characterId, cerrar, refrescar }: { inicial: Holding | null; characterId: string; cerrar: () => void; refrescar: () => Promise<void> }) {
  const db = useDb()
  const { mesa } = useMesa()
  const [v, setV] = useState({
    custom_name: inicial?.custom_name ?? '',
    custom_description: inicial?.custom_description ?? '',
    custom_weight: String(inicial?.custom_weight ?? 0),
    quantity: String(inicial?.quantity ?? 1),
  })
  const { run, busy, error } = useAccion()
  return (
    <Dialog open onClose={cerrar} title="Editar objeto">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const fila = { custom_name: v.custom_name.trim(), custom_description: v.custom_description, custom_weight: Number(v.custom_weight) || 0, quantity: Math.max(1, Math.trunc(Number(v.quantity))) }
          const r = await run(() =>
            inicial ? db.update('holdings', { id: inicial.id }, fila) : db.insert('holdings', { ...fila, mesa_id: mesa.id, character_id: characterId, location: 'inventario' }),
          )
          if (r.ok) {
            await refrescar()
            cerrar()
          }
        }}
      >
        <FormError message={error} />
        <TextField label="Nombre" value={v.custom_name} onChange={(e) => setV({ ...v, custom_name: e.target.value })} required />
        <TextArea label="Descripción" rows={3} value={v.custom_description} onChange={(e) => setV({ ...v, custom_description: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Cantidad" type="number" inputMode="numeric" min={1} value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} />
          <TextField label="Peso por unidad" type="number" inputMode="decimal" step="0.01" min={0} value={v.custom_weight} onChange={(e) => setV({ ...v, custom_weight: e.target.value })} />
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" color={COLOR} disabled={busy}>
            Guardar
          </Button>
          {inicial ? (
            <button
              type="button"
              className="ml-auto min-h-11 px-3 font-semibold text-[#f49a96]"
              onClick={async () => {
                const r = await run(() => db.remove('holdings', { id: inicial.id }))
                if (r.ok) {
                  await refrescar()
                  cerrar()
                }
              }}
            >
              Borrar
            </button>
          ) : null}
        </div>
      </form>
    </Dialog>
  )
}

/** Usar un consumible: si un efecto lleva dado se pide lo que salió (o el dado virtual). */
function UsarItem({ h, it, config, cerrar, refrescar }: { h: Holding; it: Item; config: TabProps['config']; cerrar: () => void; refrescar: () => Promise<void> }) {
  const db = useDb()
  const { toast } = useToast()
  const accion = useAccion()
  const [tiradas, setTiradas] = useState<Record<string, string>>({})
  const [virtual, setVirtual] = useState(false)
  const necesarias = it.on_use.flatMap((e, i) => tiradasNecesarias(e).map((t) => ({ ...t, i })))
  const faltan = !virtual && necesarias.some((t) => !/^-?\d+$/.test(tiradas[`${t.i}.${t.campo}`] ?? ''))
  return (
    <Dialog open onClose={cerrar} title={`Usar ${it.name}`}>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const p_tiradas = it.on_use.map((_, i) => Object.fromEntries(necesarias.filter((t) => t.i === i).map((t) => [t.campo, Math.trunc(Number(tiradas[`${t.i}.${t.campo}`]))])))
          const r = await accion.run(() => db.rpc('use_item', { p_holding: h.id, p_tiradas, p_virtual: virtual }))
          if (r.ok) {
            await refrescar()
            toast(`Usaste ${it.name}.`)
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        <ul className="m-0 pl-5 text-text-soft">
          {it.on_use.map((e, i) => (
            <li key={i}>{describirEfecto(config, e)}</li>
          ))}
          {it.on_use.length === 0 ? <li>No tiene efectos: solo se gasta.</li> : null}
        </ul>
        {necesarias.length > 0 ? (
          <>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={virtual} onChange={(e) => setVirtual(e.target.checked)} />
              Tirar todo con el dado virtual
            </label>
            {!virtual
              ? necesarias.map((t) => (
                  <CampoTirada key={`${t.i}.${t.campo}`} dice={t.dice} motivo={it.name} valor={tiradas[`${t.i}.${t.campo}`] ?? ''} onChange={(v) => setTiradas({ ...tiradas, [`${t.i}.${t.campo}`]: v })} />
                ))
              : null}
          </>
        ) : null}
        <p className="m-0 text-sm text-text-muted">
          {it.uses > 1 ? `Usos: le quedan ${h.charges ?? it.uses} de ${it.uses} a esta unidad.` : 'Se gasta una unidad.'}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || faltan}>
            Usar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** Leer un documento: contenido e imagen; si enseña habilidades, las aprende. */
function LeerItem({ h, it, cerrar, refrescar }: { h: Holding; it: Item; cerrar: () => void; refrescar: () => Promise<void> }) {
  const db = useDb()
  const { toast } = useToast()
  const accion = useAccion()
  return (
    <Dialog open onClose={cerrar} title={it.name}>
      <div className="flex flex-col gap-3">
        <FormError message={accion.error} />
        {it.content_image ? <StoredImage bucket="mesa-assets" path={it.content_image} alt={`Imagen de ${it.name}`} fallback={it.name} shape="square" className="max-h-96 w-full object-contain" /> : null}
        {it.content ? <p className="m-0 whitespace-pre-wrap text-text-soft">{it.content}</p> : <p className="m-0 text-text-muted">No tiene texto.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cerrar</Button>
          <Button
            variant="primary"
            color={COLOR}
            disabled={accion.busy}
            onClick={async () => {
              const r = await accion.run(() => db.rpc<number>('read_item', { p_holding: h.id }))
              if (r.ok) {
                await refrescar()
                toast(r.value > 0 ? `Aprendiste ${r.value} habilidad(es).` : 'Leído.')
                cerrar()
              }
            }}
          >
            Terminar de leer
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/** «Entregar ítem» del máster: buscador del glosario; la primera opción crea uno con lo escrito. */
function EntregarItem({ destino, refrescar }: { destino: { character_id: string | null; npc_id: string | null }; refrescar: () => Promise<void> }) {
  const db = useDb()
  const { mesa } = useMesa()
  const { toast } = useToast()
  const accion = useAccion()
  const items = useFilas<Item>('items', { order: [['name', 'asc']] })
  const [elegido, setElegido] = useState<string | null>(null)
  const [cantidad, setCantidad] = useState('1')
  const [crear, setCrear] = useState<string | null>(null)
  const entregar = async (itemId: string) => {
    const r = await accion.run(() => db.rpc('grant', { p_mesa: mesa.id, p_recipients: [destino], p_items: [{ item_id: itemId, qty: Math.max(1, Math.trunc(Number(cantidad) || 1)) }] }))
    if (r.ok) {
      setElegido(null)
      setCantidad('1')
      await refrescar()
      toast('Ítem entregado.')
    }
  }
  return (
    <div className="mb-3 flex flex-wrap items-end gap-2 rounded-control border border-dashed border-line p-3">
      <div className="min-w-56 flex-1">
        <Combobox
          label="Entregar ítem"
          placeholder="Busca en el glosario…"
          value={elegido}
          onChange={setElegido}
          options={(items.data ?? []).map((i) => ({ value: i.id, label: i.name }))}
          onCreate={(t) => setCrear(t)}
          createLabel={(t) => `Crear «${t}»`}
        />
      </div>
      <TextField className="w-24" label="Cantidad" type="number" inputMode="numeric" min={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
      <Button variant="primary" color={COLOR} disabled={!elegido || accion.busy} onClick={() => elegido && void entregar(elegido)}>
        Entregar
      </Button>
      <FormError message={accion.error} />
      {crear !== null ? (
        <Dialog open onClose={() => setCrear(null)} title="Nuevo ítem">
          <FormularioItem
            inicial={null}
            nombreInicial={crear}
            cerrar={() => setCrear(null)}
            alGuardar={async (item) => {
              await entregar(item.id)
            }}
          />
        </Dialog>
      ) : null}
    </div>
  )
}

/** Dar o quitar dinero (máster), como la XP. */
function DarDinero({ config, characterId, cerrar }: { config: TabProps['config']; characterId: string; cerrar: () => void }) {
  const db = useDb()
  const qc = useQueryClient()
  const { mesa } = useMesa()
  const { toast } = useToast()
  const accion = useAccion()
  const [monto, setMonto] = useState(0)
  const [signo, setSigno] = useState('dar')
  const [motivo, setMotivo] = useState('')
  return (
    <Dialog open onClose={cerrar} title="Dinero">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await accion.run(() => db.rpc('give_money', { p_mesa: mesa.id, p_targets: [{ character_id: characterId }], p_amount: signo === 'dar' ? monto : -monto, p_reason: motivo }))
          if (r.ok) {
            await qc.invalidateQueries()
            toast(signo === 'dar' ? `Diste ${formatoMoneda(config, monto)}.` : `Quitaste ${formatoMoneda(config, monto)}.`)
            cerrar()
          }
        }}
      >
        <FormError message={accion.error} />
        <SelectField className="sm:max-w-xs" label="Qué hacer" value={signo} onChange={(e) => setSigno(e.target.value)} options={[{ value: 'dar', label: 'Dar dinero' }, { value: 'quitar', label: 'Quitar dinero' }]} />
        <CampoMoneda config={config} label="Cantidad" valor={monto} onChange={setMonto} />
        <TextField label="Motivo" maxLength={120} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy || monto <= 0}>
            Guardar
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export function TabInventario({ f, config, esMaster, refrescar }: TabProps) {
  const db = useDb()
  const ctx = useMesa()
  const [editando, setEditando] = useState<Holding | null>(null)
  const [usar, setUsar] = useState<Holding | null>(null)
  const [leer, setLeer] = useState<Holding | null>(null)
  const [dinero, setDinero] = useState(false)
  const [intercambiar, setIntercambiar] = useState(false)
  const { run, busy, error } = useAccion()
  const grupo = useQuery({ queryKey: ['characters', ctx.mesa.id, 'party'], queryFn: () => db.rpc<MiembroGrupo[]>('party', { p_mesa: ctx.mesa.id }) })
  const otros = (grupo.data ?? []).filter((m) => m.id !== f.pj.id && m.status === 'approved').map((m) => ({ id: m.id, name: m.name }))
  const esDueno = f.pj.user_id === ctx.userId
  const item = (h: Holding) => f.items.find((i) => i.id === h.item_id)
  const tipoDe = (it: Item | undefined) => config.itemCategories.find((c) => c.key === it?.category)?.kind ?? 'comun'
  const peso = (h: Holding) => Number(item(h)?.weight ?? h.custom_weight ?? 0)
  const conPeso = f.holdings.map((h) => ({ ubicacion: h.location, cantidad: h.quantity, peso: peso(h) }))
  // Flip: al mover entre inventario y baúl, el objeto viaja a su nueva posición (spec §11.5).
  const flip = useRef<ReturnType<typeof Flip.getState> | null>(null)
  useLayoutEffect(() => {
    if (!flip.current) return
    Flip.from(flip.current, { duration: dur(0.35), ease: 'power2.out', absolute: true, onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: dur(0.3) }) })
    flip.current = null
  }, [f.holdings])
  const mover = async (h: Holding, location: Ubicacion) => {
    flip.current = Flip.getState('[data-flip-id]')
    const r = await run(() => db.rpc('move_holding', { p_holding: h.id, p_location: location, p_slot: null }))
    if (r.ok) await refrescar()
    else flip.current = null
  }
  const lista = (ubicacion: Ubicacion) => {
    const filas = f.holdings.filter((h) => h.location === ubicacion)
    if (filas.length === 0) return <p className="m-0 text-sm text-text-muted">Vacío.</p>
    return (
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {filas.map((h) => {
          const it = item(h)
          const tipo = tipoDe(it)
          const tier = config.tiers.find((t) => t.key === it?.tier)
          const nombre = it?.name ?? h.custom_name ?? 'Objeto'
          return (
            <li key={h.id} className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface-1 p-3" data-objeto={nombre} data-flip-id={it ? `item-${it.id}` : h.id}>
              {tier ? <TierBadge name={tier.name} color={tier.color} /> : null}
              <span className="font-semibold">{nombre}</span>
              <span className="text-sm text-text-muted tabular">
                ×{h.quantity}
                {it && it.uses > 1 ? ` · ${h.charges ?? it.uses}/${it.uses} usos` : ''} · {formatoNumero(peso(h) * h.quantity)} {config.weightUnit}
                {it && it.value > 0 ? ` · vale ${formatoMoneda(config, it.value)}` : ''}
              </span>
              <span className="ml-auto flex flex-wrap gap-1">
                {it && tipo === 'consumible' ? (
                  <Button variant="primary" color={COLOR} disabled={busy} onClick={() => setUsar(h)}>
                    Usar<span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
                {it && tipo === 'documento' ? (
                  <Button disabled={busy} onClick={() => setLeer(h)}>
                    Leer<span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
                {it?.slot ? (
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      const r = await run(() => db.rpc('move_holding', { p_holding: h.id, p_location: 'equipado', p_slot: it.slot }))
                      if (r.ok) await refrescar()
                    }}
                  >
                    Equipar<span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
                {config.modules.chest ? (
                  <Button disabled={busy} onClick={() => void mover(h, ubicacion === 'baul' ? 'inventario' : 'baul')}>
                    {ubicacion === 'baul' ? 'Al inventario' : 'Al baúl'}
                    <span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
                {!h.item_id ? (
                  <Button onClick={() => setEditando(h)}>
                    Editar<span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
                {esMaster && !h.item_id ? (
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      const r = await run(() => db.rpc('convert_loose_holding', { p_holding: h.id, p_category: 'otro' }))
                      if (r.ok) await refrescar()
                    }}
                  >
                    Pasar al glosario<span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
                {esMaster && h.item_id ? (
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      const r = await run(() => db.rpc('revoke_holding', { p_holding: h.id, p_qty: 1 }))
                      if (r.ok) await refrescar()
                    }}
                  >
                    Quitar 1<span className="sr-only"> {nombre}</span>
                  </Button>
                ) : null}
              </span>
              {it?.description || h.custom_description ? <p className="m-0 w-full text-sm text-text-muted">{it?.description || h.custom_description}</p> : null}
            </li>
          )
        })}
      </ul>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      <SectionPanel
        title="Dinero"
        icon="monedas"
        color="#f0cb7e"
        actions={
          <span className="flex flex-wrap gap-2">
            {esMaster ? <Button onClick={() => setDinero(true)}>Dar o quitar</Button> : null}
            {esDueno && otros.length > 0 ? <Button onClick={() => setIntercambiar(true)}>Intercambiar</Button> : null}
          </span>
        }
      >
        <Saldo config={config} valor={f.pj.money} className="text-2xl" />
        <ul className="m-0 mt-1 flex list-none flex-wrap gap-3 p-0 text-sm text-text-muted" aria-label="Por denominación">
          {[...config.currency]
            .sort((a, b) => b.value - a.value)
            .map((m) => (
              <li key={m.key}>
                1 {m.name.toLowerCase()} = {m.value} {[...config.currency].sort((a, b) => a.value - b.value)[0]?.name.toLowerCase()}
              </li>
            ))}
        </ul>
      </SectionPanel>
      <SectionPanel title={`Inventario · ${formatoNumero(pesoTotal(conPeso, 'inventario') + pesoTotal(conPeso, 'equipado'))} ${config.weightUnit}`} icon="inventario" color={COLOR}>
        {esMaster ? <EntregarItem destino={{ character_id: f.pj.id, npc_id: null }} refrescar={refrescar} /> : null}
        {lista('inventario')}
        <p className="m-0 mt-2 text-[13px] text-text-muted">El peso incluye lo equipado ({formatoNumero(pesoTotal(conPeso, 'equipado'))} {config.weightUnit}).</p>
      </SectionPanel>
      {config.modules.chest ? (
        <SectionPanel title={`Baúl · ${formatoNumero(pesoTotal(conPeso, 'baul'))} ${config.weightUnit}`} icon="inventario" color={COLOR}>
          {lista('baul')}
        </SectionPanel>
      ) : null}
      <SectionPanel title="Intercambios" icon="conocidos" color="#86dcc0">
        <ListaIntercambios config={config} pj={f.pj} otros={otros} holdings={f.holdings} items={f.items} />
      </SectionPanel>
      {editando ? <ObjetoSuelto inicial={editando} characterId={f.pj.id} cerrar={() => setEditando(null)} refrescar={refrescar} /> : null}
      {usar && item(usar) ? <UsarItem h={usar} it={item(usar) as Item} config={config} cerrar={() => setUsar(null)} refrescar={refrescar} /> : null}
      {leer && item(leer) ? <LeerItem h={leer} it={item(leer) as Item} cerrar={() => setLeer(null)} refrescar={refrescar} /> : null}
      {dinero ? <DarDinero config={config} characterId={f.pj.id} cerrar={() => setDinero(false)} /> : null}
      {intercambiar ? <FormularioIntercambio config={config} pj={f.pj} otros={otros} holdings={f.holdings} items={f.items} cerrar={() => setIntercambiar(false)} /> : null}
    </div>
  )
}
