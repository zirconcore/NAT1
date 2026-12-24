// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Personaje } from '@/data/api'
import { reminiscencia } from '@/domain/presets'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let local: Arnes
let master: Awaited<ReturnType<typeof usuarioListo>>
let ana: Awaited<ReturnType<typeof usuarioListo>>
let beto: Awaited<ReturnType<typeof usuarioListo>>
let mesa: string
let pjA: Personaje
let pjB: Personaje
let pocion: string
let espada: string

type Pila = { id: string; item_id: string | null; quantity: number; charges: number | null; location: string; character_id: string }
const todo12 = (): Record<string, number> => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}
const pilas = (character: string) => master.db.select<Pila>('holdings', { eq: { character_id: character } })
const pj = async (id: string) => (await master.db.select<Personaje & { money: number }>('characters', { eq: { id } }))[0]!

beforeAll(async () => {
  local = await crearArnes()
  ;[master, ana, beto] = await Promise.all([usuarioListo(local), usuarioListo(local), usuarioListo(local)])
  const r = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Mercado' })
  mesa = r.id
  await ana.db.rpc('join_mesa_by_code', { p_code: r.code })
  await beto.db.rpc('join_mesa_by_code', { p_code: r.code })
  await master.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })
  for (const [u, nombre] of [[ana, 'Ana'], [beto, 'Beto']] as const) {
    const [c] = (await u.db.insert<Personaje>('characters', { mesa_id: mesa, user_id: u.id, name: nombre, base_stats: todo12() })) as [Personaje]
    await u.db.rpc('submit_character', { p_character: c.id })
    await master.db.rpc('review_character', { p_character: c.id, p_approve: true })
    if (nombre === 'Ana') pjA = c
    else pjB = c
  }
  const tier = reminiscencia.tiers[0]!.key
  const [p] = await master.db.insert<{ id: string }>('items', {
    mesa_id: mesa,
    name: 'Poción de vida',
    tier,
    category: 'pocion',
    uses: 2,
    value: 150,
    on_use: [{ type: 'recover', resource: 'vida', amount: { dice: '2d4+2' } }, { type: 'remove_condition', conditions: ['envenenado'] }],
  })
  const [e] = await master.db.insert<{ id: string }>('items', { mesa_id: mesa, name: 'Espada', tier, category: 'arma', slot: reminiscencia.equipmentSlots[0]!.key, value: 1000 })
  pocion = p!.id
  espada = e!.id
})
afterAll(async () => {
  await local.cerrar()
})

describe('ítems e inventario (objetivos 21 y 22)', () => {
  test('el máster crea categorías desde el formulario y los conjuntos cuentan sus piezas', async () => {
    const clave = await master.db.rpc<string>('add_item_category', { p_mesa: mesa, p_name: 'Runa', p_kind: 'consumible' })
    expect(clave).toBe('runa')
    const [m] = await master.db.select<{ config: { itemCategories: { key: string }[] } }>('mesas', { eq: { id: mesa } })
    expect(m?.config.itemCategories.at(-1)?.key).toBe('runa')
    await expect(ana.db.rpc('add_item_category', { p_mesa: mesa, p_name: 'X', p_kind: 'comun' })).rejects.toMatchObject({ message: 'NOT_MASTER' })
    const [set] = await master.db.insert<{ id: string }>('item_sets', { mesa_id: mesa, name: 'Set del guerrero', bonus: [{ target: 'stat:fuerza', value: 2 }] })
    await master.db.update('items', { id: espada }, { set_id: set!.id })
    const [s] = await ana.db.select<{ piece_count: number }>('item_sets', { eq: { id: set!.id } })
    expect(s?.piece_count).toBe(1)
  })

  test('el jugador ya no agrega objetos; el máster entrega y convierte los escritos a mano', async () => {
    await expect(ana.db.insert('holdings', { mesa_id: mesa, character_id: pjA.id, custom_name: 'Piedra' })).rejects.toMatchObject({ code: '42501' })
    const [suelto] = await master.db.insert<{ id: string }>('holdings', { mesa_id: mesa, character_id: pjA.id, custom_name: 'Piedra rara', custom_weight: 1 })
    const nuevo = await master.db.rpc<string>('convert_loose_holding', { p_holding: suelto!.id, p_category: 'material' })
    const [item] = await master.db.select<{ name: string; category: string }>('items', { eq: { id: nuevo } })
    expect(item).toMatchObject({ name: 'Piedra rara', category: 'material' })
    await master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pjA.id }, { character_id: pjB.id }], p_items: [{ item_id: pocion, qty: 2 }, { item_id: espada, qty: 1 }] })
  })

  test('usar un consumible aplica sus efectos, valida la tirada y gasta las cargas', async () => {
    const [h] = (await pilas(pjA.id)).filter((x) => x.item_id === pocion)
    await master.db.rpc('apply_effect', { p_character: pjA.id, p_npc: null, p_spec: { type: 'damage', resource: 'vida', amount: 9 } })
    await master.db.rpc('apply_effect', { p_character: pjA.id, p_npc: null, p_spec: { type: 'add_condition', condition: 'envenenado', turns: 3 } })
    await expect(ana.db.rpc('use_item', { p_holding: h!.id, p_tiradas: [{ amount: 11 }] })).rejects.toMatchObject({ message: 'TIRADA_FUERA_DE_RANGO' })
    await expect(beto.db.rpc('use_item', { p_holding: h!.id, p_tiradas: [{ amount: 6 }] })).rejects.toMatchObject({ message: 'FORBIDDEN' })
    const hechos = await ana.db.rpc<{ type: string; amount?: number }[]>('use_item', { p_holding: h!.id, p_tiradas: [{ amount: 6 }] })
    expect(hechos[0]).toMatchObject({ type: 'recover', amount: 6 })
    expect((await pj(pjA.id)).resource_spent.vida).toBe(3)
    expect(await master.db.select('effects', { eq: { character_id: pjA.id } })).toEqual([])
    // La poción tiene 2 usos por unidad: queda la misma pila con 1 carga.
    let p = (await pilas(pjA.id)).find((x) => x.id === h!.id)!
    expect([p.quantity, p.charges]).toEqual([2, 1])
    await ana.db.rpc('use_item', { p_holding: h!.id, p_virtual: true })
    p = (await pilas(pjA.id)).find((x) => x.id === h!.id)!
    expect([p.quantity, p.charges]).toEqual([1, null])
    const espadaA = (await pilas(pjA.id)).find((x) => x.item_id === espada)!
    await expect(ana.db.rpc('use_item', { p_holding: espadaA.id })).rejects.toMatchObject({ message: 'NO_CONSUMIBLE' })
  })

  test('leer un documento enseña sus habilidades una sola vez', async () => {
    const [skill] = await master.db.insert<{ id: string }>('skills', { mesa_id: mesa, name: 'Bola de fuego' })
    const [libro] = await master.db.insert<{ id: string }>('items', { mesa_id: mesa, name: 'Tomo', tier: reminiscencia.tiers[0]!.key, category: 'libro', content: 'Ignis…' })
    await master.db.insert('item_skills', { item_id: libro!.id, skill_id: skill!.id })
    await master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pjA.id }], p_items: [{ item_id: libro!.id, qty: 1 }] })
    const h = (await pilas(pjA.id)).find((x) => x.item_id === libro!.id)!
    expect(await ana.db.rpc('read_item', { p_holding: h.id })).toBe(1)
    expect(await ana.db.rpc('read_item', { p_holding: h.id })).toBe(0)
  })
})

describe('dinero e intercambios (decisión 8 y objetivo 23)', () => {
  test('el máster da y quita dinero; nadie queda en negativo ni lo cambia a mano', async () => {
    await master.db.rpc('give_money', { p_mesa: mesa, p_targets: [{ character_id: pjA.id }, { character_id: pjB.id }], p_amount: 500, p_reason: 'Botín' })
    await master.db.rpc('give_money', { p_mesa: mesa, p_targets: [{ character_id: pjB.id }], p_amount: -100 })
    expect((await pj(pjA.id)).money).toBe(500)
    expect((await pj(pjB.id)).money).toBe(400)
    await expect(master.db.rpc('give_money', { p_mesa: mesa, p_targets: [{ character_id: pjB.id }], p_amount: -401 })).rejects.toMatchObject({ message: 'SIN_DINERO' })
    await expect(ana.db.update('characters', { id: pjA.id }, { money: 99999 })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
  })

  test('venta con contraoferta: todo se mueve junto al aceptar', async () => {
    const pocionA = (await pilas(pjA.id)).find((x) => x.item_id === pocion)!
    const espadaB = (await pilas(pjB.id)).find((x) => x.item_id === espada)!
    // Ana ofrece su poción por 300; Beto contraoferta: la poción y la espada de Beto por 200 más.
    const id = await ana.db.rpc<string>('propose_trade', { p_from: pjA.id, p_to: pjB.id, p_give: { items: [{ holding_id: pocionA.id, qty: 1 }], money: 0 }, p_ask: { money: 300, items: [] } })
    const vistos = await beto.db.select<{ give: { items: { name: string }[] } }>('trades', { eq: { id } })
    expect(vistos[0]?.give.items[0]?.name).toBe('Poción de vida')
    await expect(ana.db.rpc('accept_trade', { p_trade: id })).rejects.toMatchObject({ message: 'NO_ES_TU_TURNO' })
    await beto.db.rpc('counter_trade', { p_trade: id, p_give: { items: [{ holding_id: pocionA.id, qty: 1 }], money: 200 }, p_ask: { items: [{ holding_id: espadaB.id, qty: 1 }], money: 0 } })
    await expect(beto.db.rpc('accept_trade', { p_trade: id })).rejects.toMatchObject({ message: 'NO_ES_TU_TURNO' })
    await ana.db.rpc('accept_trade', { p_trade: id })
    expect((await pj(pjA.id)).money).toBe(300)
    expect((await pilas(pjA.id)).some((x) => x.item_id === espada && x.quantity === 2)).toBe(true)
    expect((await pilas(pjB.id)).some((x) => x.item_id === pocion)).toBe(true)
    const [t] = await master.db.select<{ status: string; history: unknown[] }>('trades', { eq: { id } })
    expect(t).toMatchObject({ status: 'aceptado' })
    expect(t?.history).toHaveLength(1)
  })

  test('no se ofrece lo equipado, y si falta dinero al aceptar no se mueve nada; quien ofreció puede cancelar', async () => {
    const espadaA = (await pilas(pjA.id)).find((x) => x.item_id === espada)!
    await ana.db.rpc('move_holding', { p_holding: espadaA.id, p_location: 'equipado', p_slot: null })
    const equipada = (await pilas(pjA.id)).find((x) => x.item_id === espada && x.location === 'equipado')!
    await expect(ana.db.rpc('propose_trade', { p_from: pjA.id, p_to: pjB.id, p_give: { items: [{ holding_id: equipada.id, qty: 1 }] }, p_ask: {} })).rejects.toMatchObject({
      message: 'DESEQUIPA_PRIMERO',
    })
    // Regalo de dinero con un pedido que Beto no puede pagar.
    const id = await ana.db.rpc<string>('propose_trade', { p_from: pjA.id, p_to: pjB.id, p_give: { money: 10 }, p_ask: { money: 9999 } })
    await expect(beto.db.rpc('accept_trade', { p_trade: id })).rejects.toMatchObject({ message: 'SIN_DINERO' })
    expect((await pj(pjA.id)).money).toBe(300)
    await expect(beto.db.rpc('cancel_trade', { p_trade: id })).rejects.toMatchObject({ message: 'NO_ES_TU_TURNO' })
    await ana.db.rpc('cancel_trade', { p_trade: id })
    const regalo = await ana.db.rpc<string>('propose_trade', { p_from: pjA.id, p_to: pjB.id, p_give: { money: 50 }, p_ask: {} })
    await beto.db.rpc('reject_trade', { p_trade: regalo })
    const [t] = await ana.db.select<{ status: string }>('trades', { eq: { id: regalo } })
    expect(t?.status).toBe('rechazado')
  })
})
