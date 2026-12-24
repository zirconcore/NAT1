// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Personaje } from '@/data/api'
import { reminiscencia } from '@/domain/presets'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let local: Arnes
let master: Awaited<ReturnType<typeof usuarioListo>>
let jugador: Awaited<ReturnType<typeof usuarioListo>>
let otro: Awaited<ReturnType<typeof usuarioListo>>
let mesa: string
let pj: Personaje
let pj2: Personaje
let npc: string
let npc2: string

const todo12 = (): Record<string, number> => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}
const leerPj = async (id: string) => (await master.db.select<Personaje & { ac_overrides: Record<string, unknown> }>('characters', { eq: { id } }))[0]!
type Fila = { id: string; character_id: string | null; npc_id: string | null; initiative: number | null; tiebreak: number[]; order_index: number | null; name: string }

beforeAll(async () => {
  local = await crearArnes()
  ;[master, jugador, otro] = await Promise.all([usuarioListo(local), usuarioListo(local), usuarioListo(local)])
  const r = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Turnos' })
  mesa = r.id
  await jugador.db.rpc('join_mesa_by_code', { p_code: r.code })
  await otro.db.rpc('join_mesa_by_code', { p_code: r.code })
  await master.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })
  for (const [u, nombre] of [[jugador, 'Lira'], [otro, 'Bram']] as const) {
    const [c] = (await u.db.insert<Personaje>('characters', { mesa_id: mesa, user_id: u.id, name: nombre, base_stats: todo12() })) as [Personaje]
    await u.db.rpc('submit_character', { p_character: c.id })
    await master.db.rpc('review_character', { p_character: c.id, p_approve: true })
    if (nombre === 'Lira') pj = c
    else pj2 = c
  }
  const npcs = await master.db.insert<{ id: string }>('npcs', [
    { mesa_id: mesa, name: 'Orco' },
    { mesa_id: mesa, name: 'Trasgo' },
  ])
  npc = npcs[0]!.id
  npc2 = npcs[1]!.id
})
afterAll(async () => {
  await local.cerrar()
})

describe('dado justo (objetivo 18)', () => {
  test('cada cara del d20 sale con la misma frecuencia y la tirada queda en los eventos', async () => {
    const [f] = await local.base.query<{ caras: number; min: number; max: number }>(
      'select count(distinct v)::int as caras, min(n)::int as min, max(n)::int as max from (select v, count(*) as n from (select app_meta.tirar(20) as v from generate_series(1, 8000)) t group by v) x',
    )
    // 8000 tiradas: 400 por cara en promedio; con un dado justo cada cara cae holgadamente en 300–500.
    expect(f?.caras).toBe(20)
    expect(f?.min).toBeGreaterThan(300)
    expect(f?.max).toBeLessThan(500)
    const r = await jugador.db.rpc<{ rolls: number[]; total: number; plus: number }>('roll_dice', { p_mesa: mesa, p_expr: '2d4+2', p_motivo: 'Poción' })
    expect(r.rolls).toHaveLength(2)
    expect(r.total).toBe(r.rolls[0]! + r.rolls[1]! + 2)
    await expect(jugador.db.rpc('roll_dice', { p_mesa: mesa, p_expr: '2d' })).rejects.toMatchObject({ message: 'DADO_INVALIDO' })
    const eventos = await master.db.select<{ kind: string; payload: { motivo: string } }>('events', { eq: { mesa_id: mesa, kind: 'die_roll' } })
    expect(eventos.some((e) => e.payload.motivo === 'Poción')).toBe(true)
  })
})

describe('efectos y buffos del máster (objetivos 17 y 19)', () => {
  test('el máster aplica efectos; el jugador los ve pero no los toca', async () => {
    await expect(jugador.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'buff', target: 'stat:fuerza', amount: 2, turns: 2 } })).rejects.toMatchObject({
      message: 'NOT_MASTER',
    })
    await master.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'buff', target: 'stat:fuerza', amount: 2, turns: 2 }, p_label: 'Furia' })
    await master.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'buff', target: 'ac:bloqueo', amount: 1, turns: null } })
    await master.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'add_condition', condition: 'envenenado', turns: 3 } })
    expect((await leerPj(pj.id)).buffs).toEqual({ 'stat:fuerza': 2, 'ac:bloqueo': 1 })
    const vistos = await jugador.db.select<{ target: string; source_label: string }>('effects', { eq: { character_id: pj.id } })
    expect(vistos.map((e) => e.target).sort()).toEqual(['ac:bloqueo', 'condition:envenenado', 'stat:fuerza'])
    expect(await otro.db.select('effects', { eq: { character_id: pj.id } })).toEqual([])
    await master.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'damage', resource: 'vida', amount: 5 } })
    expect((await leerPj(pj.id)).resource_spent.vida).toBe(5)
    await master.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'recover', resource: 'vida', amount: 9 } })
    expect((await leerPj(pj.id)).resource_spent.vida).toBe(0)
    // El caché de buffos no va al historial; los efectos sí.
    const hist = await master.db.select<{ tabla: string }>('historial', { eq: { mesa_id: mesa } })
    expect(hist.filter((h) => h.tabla === 'effects').length).toBeGreaterThanOrEqual(3)
  })

  test('el armor class acepta base y ajuste del máster con motivo', async () => {
    await master.db.rpc('set_ac_override', { p_character: pj.id, p_npc: null, p_key: 'bloqueo', p_base: 12, p_ajuste: -1, p_motivo: 'Armadura rota' })
    expect((await leerPj(pj.id)).ac_overrides).toEqual({ bloqueo: { base: 12, ajuste: -1, motivo: 'Armadura rota' } })
    await expect(jugador.db.update('characters', { id: pj.id }, { ac_overrides: {} })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
    await master.db.rpc('set_ac_override', { p_character: null, p_npc: npc, p_key: 'bloqueo', p_base: null, p_ajuste: 2, p_motivo: '' })
    const [o] = await master.db.select<{ ac_overrides: unknown }>('npcs', { eq: { id: npc } })
    expect(o?.ac_overrides).toEqual({ bloqueo: { ajuste: 2 } })
  })
})

describe('combate por turnos (objetivo 18)', () => {
  let combate: string
  const participantes = async () => master.db.select<Fila>('combat_participants', { eq: { combat_id: combate } })
  const de = (filas: Fila[], id: string) => filas.find((f) => f.character_id === id || f.npc_id === id)!

  test('iniciativa: cada jugador tira la suya, el máster tira la de los NPC, y los empates se desempatan', async () => {
    combate = await master.db.rpc<string>('start_combat', { p_mesa: mesa, p_characters: [pj.id, pj2.id], p_npcs: [npc, npc2] })
    await expect(master.db.rpc('start_combat', { p_mesa: mesa, p_characters: [pj.id], p_npcs: [] })).rejects.toMatchObject({ message: 'COMBATE_ACTIVO' })
    let filas = await participantes()
    await expect(otro.db.rpc('set_initiative', { p_participant: de(filas, pj.id).id, p_value: 20 })).rejects.toMatchObject({ message: 'FORBIDDEN' })
    await jugador.db.rpc('set_initiative', { p_participant: de(filas, pj.id).id, p_value: 15 })
    await otro.db.rpc('set_initiative', { p_participant: de(filas, pj2.id).id, p_value: 15 })
    await expect(master.db.rpc('begin_rounds', { p_combat: combate })).rejects.toMatchObject({ message: 'FALTAN_TIRADAS' })
    await master.db.rpc('roll_npc_initiatives', { p_combat: combate })
    // Para la prueba, los NPC quedan con valores fijos y sin empatar con los jugadores.
    filas = await participantes()
    await master.db.rpc('set_initiative', { p_participant: de(filas, npc).id, p_value: 18 })
    await master.db.rpc('set_initiative', { p_participant: de(filas, npc2).id, p_value: 3 })
    await expect(master.db.rpc('begin_rounds', { p_combat: combate })).rejects.toMatchObject({ message: 'EMPATE_PENDIENTE' })
    await jugador.db.rpc('set_tiebreak', { p_participant: de(filas, pj.id).id, p_value: 9 })
    await expect(jugador.db.rpc('set_tiebreak', { p_participant: de(filas, pj.id).id, p_value: 4 })).rejects.toMatchObject({ message: 'INVALID_STATE' })
    await otro.db.rpc('set_tiebreak', { p_participant: de(filas, pj2.id).id, p_value: 9 })
    // Vuelven a empatar: tiran otra vez.
    const v = await jugador.db.rpc<number>('set_tiebreak', { p_participant: de(filas, pj.id).id, p_value: 0, p_virtual: true })
    expect(v).toBeGreaterThanOrEqual(1)
    await otro.db.rpc('set_tiebreak', { p_participant: de(filas, pj2.id).id, p_value: v === 20 ? 1 : v + 1 })
    await master.db.rpc('begin_rounds', { p_combat: combate })
    filas = await participantes()
    const orden = [...filas].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)).map((f) => f.name)
    expect(orden).toEqual(v === 20 ? ['Orco', 'Lira', 'Bram', 'Trasgo'] : ['Orco', 'Bram', 'Lira', 'Trasgo'])
  })

  test('al pasar el turno se descuentan las duraciones del afectado y el veneno resta vida', async () => {
    const vidaAntes = (await leerPj(pj.id)).resource_spent.vida ?? 0
    // Turno 1: Orco → pasa a quien sigue. Se recorre la ronda hasta que le toque y termine Lira.
    const filas = await participantes()
    const lira = de(filas, pj.id)
    const [c0] = await master.db.select<{ current_index: number }>('combats', { eq: { id: combate } })
    let actual = c0!.current_index
    while (actual !== lira.order_index) {
      await master.db.rpc('next_turn', { p_combat: combate })
      actual = (await master.db.select<{ current_index: number }>('combats', { eq: { id: combate } }))[0]!.current_index
    }
    // Al empezar el turno de Lira, el veneno (−2 por turno) le resta vida.
    expect((await leerPj(pj.id)).resource_spent.vida).toBe(vidaAntes + 2)
    await master.db.rpc('next_turn', { p_combat: combate })
    const efectos = await master.db.select<{ target: string; turns_left: number | null }>('effects', { eq: { character_id: pj.id } })
    expect(efectos.find((e) => e.target === 'stat:fuerza')?.turns_left).toBe(1)
    expect(efectos.find((e) => e.target === 'condition:envenenado')?.turns_left).toBe(2)
    await expect(otro.db.rpc('next_turn', { p_combat: combate })).rejects.toMatchObject({ message: 'NOT_MASTER' })
  })

  test('reordenar, sacar participantes y terminar quitando los efectos temporales', async () => {
    let filas = await participantes()
    const trasgo = de(filas, npc2)
    await master.db.rpc('move_participant', { p_participant: trasgo.id, p_delta: -1 })
    filas = await participantes()
    expect(de(filas, npc2).order_index).toBe((trasgo.order_index ?? 0) - 1)
    await master.db.rpc('remove_participant', { p_participant: trasgo.id })
    filas = await participantes()
    expect(filas.map((f) => f.order_index).sort()).toEqual([0, 1, 2])
    await master.db.rpc('apply_effect', { p_character: pj2.id, p_npc: null, p_spec: { type: 'buff', target: 'stat:fuerza', amount: 1, turns: null, untilCombatEnd: true } })
    await master.db.rpc('end_combat', { p_combat: combate, p_quitar_temporales: true })
    const restantes = await master.db.select<{ target: string }>('effects', { eq: { mesa_id: mesa } })
    // Solo queda el buffo sin duración (ac:bloqueo +1).
    expect(restantes.map((e) => e.target)).toEqual(['ac:bloqueo'])
    expect((await leerPj(pj.id)).buffs).toEqual({ 'ac:bloqueo': 1 })
    expect((await leerPj(pj2.id)).buffs).toEqual({})
  })

  test('con la mesa cerrada no se aplican efectos ni se inicia combate', async () => {
    await master.db.rpc('set_mesa_open', { p_mesa: mesa, p_open: false })
    await expect(master.db.rpc('apply_effect', { p_character: pj.id, p_npc: null, p_spec: { type: 'buff', target: 'stat:fuerza', amount: 1, turns: 1 } })).rejects.toMatchObject({
      message: 'MESA_CERRADA',
    })
    await expect(master.db.rpc('start_combat', { p_mesa: mesa, p_characters: [pj.id], p_npcs: [] })).rejects.toMatchObject({ message: 'MESA_CERRADA' })
    await master.db.rpc('set_mesa_open', { p_mesa: mesa, p_open: true })
  })
})
