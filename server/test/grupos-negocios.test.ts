// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Personaje } from '@/data/api'
import { reminiscencia } from '@/domain/presets'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let local: Arnes
let master: Awaited<ReturnType<typeof usuarioListo>>
let ana: Awaited<ReturnType<typeof usuarioListo>>
let beto: Awaited<ReturnType<typeof usuarioListo>>
let cata: Awaited<ReturnType<typeof usuarioListo>>
let mesa: string
const pjs: Record<string, Personaje> = {}
let orco: string

type Miembro = { id: string; character_id: string | null; npc_id: string | null; role: string; status: string }
const todo12 = (): Record<string, number> => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}
const dinero = async (id: string) => (await master.db.select<{ money: number }>('characters', { eq: { id } }))[0]!.money

beforeAll(async () => {
  local = await crearArnes()
  ;[master, ana, beto, cata] = await Promise.all([usuarioListo(local), usuarioListo(local), usuarioListo(local), usuarioListo(local)])
  const r = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Gremios' })
  mesa = r.id
  for (const u of [ana, beto, cata]) await u.db.rpc('join_mesa_by_code', { p_code: r.code })
  await master.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })
  for (const [u, nombre] of [[ana, 'Ana'], [beto, 'Beto'], [cata, 'Cata']] as const) {
    const [c] = (await u.db.insert<Personaje>('characters', { mesa_id: mesa, user_id: u.id, name: nombre, base_stats: todo12() })) as [Personaje]
    await u.db.rpc('submit_character', { p_character: c.id })
    await master.db.rpc('review_character', { p_character: c.id, p_approve: true })
    pjs[nombre] = c
  }
  const [n] = await master.db.insert<{ id: string }>('npcs', { mesa_id: mesa, name: 'Orco' })
  orco = n!.id
})
afterAll(async () => {
  await local.cerrar()
})

describe('grupos (objetivo 28)', () => {
  let grupo: string
  const miembros = () => master.db.select<Miembro>('group_members', { eq: { group_id: grupo } })

  test('un jugador crea un grupo y queda como líder; invitar pide consentimiento', async () => {
    grupo = await ana.db.rpc<string>('create_group', { p_mesa: mesa, p_name: 'Los Cuervos', p_character: pjs.Ana!.id })
    await expect(beto.db.rpc('create_group', { p_mesa: mesa, p_name: 'X', p_character: pjs.Ana!.id })).rejects.toMatchObject({ message: 'FORBIDDEN' })
    await ana.db.rpc('invite_to_group', { p_group: grupo, p_character: pjs.Beto!.id })
    await expect(beto.db.rpc('invite_to_group', { p_group: grupo, p_character: pjs.Cata!.id })).rejects.toMatchObject({ message: 'SOLO_LIDER' })
    const invitado = (await miembros()).find((m) => m.character_id === pjs.Beto!.id)!
    expect(invitado.status).toBe('invitado')
    await expect(cata.db.rpc('respond_group_invite', { p_member: invitado.id, p_accept: true })).rejects.toMatchObject({ message: 'FORBIDDEN' })
    await beto.db.rpc('respond_group_invite', { p_member: invitado.id, p_accept: true })
    await ana.db.rpc('invite_to_group', { p_group: grupo, p_character: pjs.Cata!.id })
    await cata.db.rpc('respond_group_invite', { p_member: (await miembros()).find((m) => m.character_id === pjs.Cata!.id)!.id, p_accept: true })
    await ana.db.rpc('set_group_role', { p_member: (await miembros()).find((m) => m.character_id === pjs.Cata!.id)!.id, p_role: 'colider' })
  })

  test('el líder propone un NPC que conoce y el máster decide por él', async () => {
    expect(await ana.db.rpc('known_npcs', { p_character: pjs.Ana!.id })).toEqual([])
    await master.db.insert('relationships', { mesa_id: mesa, from_character_id: pjs.Ana!.id, to_npc_id: orco })
    expect(await ana.db.rpc('known_npcs', { p_character: pjs.Ana!.id })).toEqual([{ id: orco, name: 'Orco' }])
    await ana.db.rpc('propose_npc', { p_group: grupo, p_npc: orco })
    const propuesto = (await miembros()).find((m) => m.npc_id === orco)!
    expect(propuesto.status).toBe('propuesto')
    // Los jugadores no ven las filas de NPC.
    expect((await ana.db.select<Miembro>('group_members', { eq: { group_id: grupo } })).some((m) => m.npc_id)).toBe(false)
    await master.db.rpc('resolve_npc_proposal', { p_member: propuesto.id, p_accept: true })
    await expect(ana.db.rpc('remove_group_members', { p_group: grupo, p_ids: [propuesto.id] })).rejects.toMatchObject({ message: 'SOLO_MASTER_NPC' })
  })

  test('si el líder se va, lo reemplaza el colíder más antiguo', async () => {
    await ana.db.rpc('leave_group', { p_group: grupo })
    const m = await miembros()
    expect(m.find((x) => x.character_id === pjs.Cata!.id)?.role).toBe('lider')
    expect(m.some((x) => x.character_id === pjs.Ana!.id)).toBe(false)
    await expect(ana.db.rpc('update_group', { p_group: grupo, p_name: 'Otro', p_description: '', p_icon_path: null })).rejects.toMatchObject({ message: 'SOLO_LIDER' })
    await cata.db.rpc('update_group', { p_group: grupo, p_name: 'Los Cuervos', p_description: 'Mercenarios', p_icon_path: `${mesa}/groups/${grupo}.webp` })
  })
})

describe('negocios (objetivo 29)', () => {
  let negocio: string
  let grupo: string

  test('un jugador propone y el máster aprueba; el máster arma involucrados y cobros', async () => {
    const propuesto = await beto.db.rpc<string>('propose_business', { p_character: pjs.Beto!.id, p_name: 'Taller', p_kind: 'taller' })
    await master.db.rpc('approve_business', { p_business: propuesto, p_accept: false })
    expect(await master.db.select('businesses', { eq: { id: propuesto } })).toEqual([])
    grupo = (await master.db.select<{ id: string }>('groups', { eq: { mesa_id: mesa } }))[0]!.id
    await expect(
      master.db.rpc('save_business', { p_business: null, p_data: { mesa_id: mesa, name: 'El Grifo' }, p_members: [{ character_id: pjs.Ana!.id, role: 'dueno', share_pct: 50 }], p_charges: [] }),
    ).rejects.toMatchObject({ message: 'PARTICIPACION_100' })
    negocio = await master.db.rpc<string>('save_business', {
      p_business: null,
      p_data: { mesa_id: mesa, name: 'Taberna El Grifo', kind: 'taberna', commission_pct: 5, maintenance: 1000, maintenance_period: 'semana' },
      p_members: [
        { ref: 'a', character_id: pjs.Ana!.id, role: 'dueno', share_pct: 60 },
        { ref: 'g', group_id: grupo, role: 'socio', share_pct: 40 },
        { ref: 'o', npc_id: orco, role: 'cliente', share_pct: 0 },
      ],
      p_charges: [{ label: 'Cuota del orco', amount_kind: 'fijo', amount: 500, frequency: 'semana', payer: 'o', receiver: null }],
    })
    await master.db.rpc('give_money', { p_mesa: mesa, p_targets: [{ npc_id: orco }], p_amount: 10000 })
    expect(await beto.db.select('businesses', { eq: { id: negocio } })).toHaveLength(1)
    expect(await master.db.select('businesses', { eq: { id: negocio } })).toHaveLength(1)
  })

  test('las ventas descuentan la comisión y el cierre reparte por participación', async () => {
    await ana.db.rpc('record_sale', { p_business: negocio, p_amount: 20000, p_note: 'Barril de cerveza' })
    const antes = { ana: await dinero(pjs.Ana!.id), beto: await dinero(pjs.Beto!.id), cata: await dinero(pjs.Cata!.id) }
    const vista = await master.db.rpc<{ period_id: string; commission: number; income: number; maintenance: number; net: number; split: { amount: number }[] }>('preview_close_period', { p_business: negocio, p_days: 7 })
    // Comisión 5 % de 20 000 = 1000; cuota del orco +500; mantenimiento 1000 (1 semana).
    expect(vista).toMatchObject({ commission: 1000, income: 1500, maintenance: 1000, net: 500 })
    expect(vista.split.map((s) => s.amount)).toEqual([300, 200])
    await master.db.rpc('close_period', { p_period: vista.period_id })
    // Ana: 19 000 de su venta + 300 de participación; el grupo (Beto y Cata) se reparte 200.
    expect(await dinero(pjs.Ana!.id)).toBe(antes.ana + 19000 + 300)
    expect(await dinero(pjs.Beto!.id)).toBe(antes.beto + 100)
    expect(await dinero(pjs.Cata!.id)).toBe(antes.cata + 100)
    const [o] = await master.db.select<{ money: number }>('npcs', { eq: { id: orco } })
    expect(o?.money).toBe(9500)
    await expect(master.db.rpc('close_period', { p_period: vista.period_id })).rejects.toMatchObject({ message: 'NOT_FOUND' })
  })

  test('con rendimiento, la tirada de d100 + días decide el mantenimiento', async () => {
    await master.db.rpc('save_business', { p_business: negocio, p_data: { performance_roll: true }, p_members: (await master.db.select<{ id: string; role: string; share_pct: number }>('business_members', { eq: { business_id: negocio } })).map((m) => ({ id: m.id, role: m.role, share_pct: m.share_pct })), p_charges: [] })
    const mala = await master.db.rpc<{ maintenance: number; maintenance_factor: number }>('preview_close_period', { p_business: negocio, p_days: 7, p_roll: 5 })
    expect(mala).toMatchObject({ maintenance: 1500, maintenance_factor: 1.5 })
    const buena = await master.db.rpc<{ maintenance: number; extra: number }>('preview_close_period', { p_business: negocio, p_days: 7, p_roll: 90 })
    expect(buena.maintenance).toBe(0)
    // 90 + 7 = 97: gana 3d10 × 5 en oro (100).
    expect(buena.extra).toBeGreaterThanOrEqual(3 * 5 * 100)
    await expect(master.db.rpc('preview_close_period', { p_business: negocio, p_days: 7, p_roll: 101 })).rejects.toMatchObject({ message: 'TIRADA_FUERA_DE_RANGO' })
  })
})
