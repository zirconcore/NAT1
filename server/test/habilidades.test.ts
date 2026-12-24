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
let furia: string
let furiaCs: string

const todo12 = (): Record<string, number> => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}
const pj = async (id: string) => (await master.db.select<Personaje>('characters', { eq: { id } }))[0]!
const cs = async (id: string) => (await master.db.select<{ twenties: number; skill_id: string }>('character_skills', { eq: { id } }))[0]!

beforeAll(async () => {
  local = await crearArnes()
  ;[master, ana, beto] = await Promise.all([usuarioListo(local), usuarioListo(local), usuarioListo(local)])
  const r = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Escuela' })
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
  // Furia: d20, mínimo 10, cuesta 3 de Maná; tabla de resultados como en la especificación.
  const [s] = await master.db.insert<{ id: string }>('skills', {
    mesa_id: mesa,
    name: 'Furia',
    kind: 'activa',
    cost_amount: 3,
    cost_resource: 'mana',
    activation_die: 20,
    activation_min: 10,
    target_mode: 'self',
    effects: [],
    outcomes: [
      { from: 10, to: 14, effects: [{ type: 'buff', target: 'stat:fuerza', amount: { fixed: 2 }, turns: { fixed: 2 } }] },
      { from: 15, to: 19, effects: [{ type: 'buff', target: 'stat:fuerza', amount: { dice: '1d4+2' }, turns: { fixed: 3 } }] },
      { from: 20, to: 99, effects: [{ type: 'buff', target: 'stat:fuerza', amount: { fixed: 6 }, turns: { fixed: 3 } }, { type: 'remove_condition', conditions: ['asustado'] }] },
    ],
  })
  furia = s!.id
  await master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pjA.id }], p_skills: [furia] })
  furiaCs = (await master.db.select<{ id: string }>('character_skills', { eq: { character_id: pjA.id, skill_id: furia } }))[0]!.id
})
afterAll(async () => {
  await local.cerrar()
})

describe('usar habilidad (objetivos 24 y 27)', () => {
  test('una tirada que no llega al mínimo no activa, pero cobra el costo', async () => {
    const r = await ana.db.rpc<{ activated: boolean; total: number }>('use_skill', { p_character_skill: furiaCs, p_roll: 7 })
    expect(r).toMatchObject({ activated: false, total: 7 })
    expect((await pj(pjA.id)).resource_spent.mana).toBe(3)
    expect(await master.db.select('effects', { eq: { character_id: pjA.id } })).toEqual([])
  })

  test('la fila de resultados decide el efecto, y los dados se validan', async () => {
    await expect(ana.db.rpc('use_skill', { p_character_skill: furiaCs, p_roll: 21 })).rejects.toMatchObject({ message: 'TIRADA_FUERA_DE_RANGO' })
    await expect(ana.db.rpc('use_skill', { p_character_skill: furiaCs, p_roll: 16, p_tiradas: [{ amount: 9 }] })).rejects.toMatchObject({ message: 'TIRADA_FUERA_DE_RANGO' })
    // Nada se cobró en los intentos fallidos.
    expect((await pj(pjA.id)).resource_spent.mana).toBe(3)
    const r = await ana.db.rpc<{ activated: boolean; effects: { amount: number; turns: number }[] }>('use_skill', { p_character_skill: furiaCs, p_roll: 16, p_tiradas: [{ amount: 5 }] })
    expect(r.activated).toBe(true)
    expect(r.effects[0]).toMatchObject({ amount: 5, turns: 3 })
    expect((await pj(pjA.id)).buffs['stat:fuerza']).toBe(5)
  })

  test('un 20 natural suma al contador; jugador y máster lo corrigen con + y −', async () => {
    await ana.db.rpc('use_skill', { p_character_skill: furiaCs, p_roll: 20 })
    expect((await cs(furiaCs)).twenties).toBe(1)
    expect(await ana.db.rpc('adjust_twenty', { p_character_skill: furiaCs, p_delta: 1 })).toBe(2)
    expect(await master.db.rpc('adjust_twenty', { p_character_skill: furiaCs, p_delta: -1 })).toBe(1)
    await expect(beto.db.rpc('adjust_twenty', { p_character_skill: furiaCs, p_delta: 1 })).rejects.toMatchObject({ message: 'FORBIDDEN' })
    const hist = await master.db.select<{ tabla: string }>('historial', { eq: { mesa_id: mesa, tabla: 'character_skills' } })
    expect(hist.length).toBeGreaterThanOrEqual(3)
  })

  test('sin recurso para el costo no deja usarla', async () => {
    // Maná base 20: ya se gastaron 9; se gasta el resto.
    await master.db.rpc('apply_effect', { p_character: pjA.id, p_npc: null, p_spec: { type: 'damage', resource: 'mana', amount: 10 } })
    await expect(ana.db.rpc('use_skill', { p_character_skill: furiaCs, p_roll: 12 })).rejects.toMatchObject({ message: 'SIN_RECURSO' })
    expect((await pj(pjA.id)).resource_spent.mana).toBe(19)
  })

  test('una habilidad que afecta a otro aplica sus efectos al elegido', async () => {
    const [cura] = await master.db.insert<{ id: string }>('skills', {
      mesa_id: mesa,
      name: 'Curar',
      kind: 'activa',
      activation_die: 20,
      activation_min: 2,
      target_mode: 'one',
      effects: [{ type: 'recover', resource: 'vida', amount: { fixed: 4 } }],
      outcomes: [],
    })
    await master.db.rpc('apply_effect', { p_character: pjB.id, p_npc: null, p_spec: { type: 'damage', resource: 'vida', amount: 6 } })
    await master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pjA.id }], p_skills: [cura!.id] })
    const curaCs = (await master.db.select<{ id: string }>('character_skills', { eq: { character_id: pjA.id, skill_id: cura!.id } }))[0]!.id
    await expect(ana.db.rpc('use_skill', { p_character_skill: curaCs, p_roll: 10 })).rejects.toMatchObject({ message: 'ELIGE_OBJETIVO' })
    await ana.db.rpc('use_skill', { p_character_skill: curaCs, p_roll: 10, p_targets: [{ character_id: pjB.id }] })
    expect((await pj(pjB.id)).resource_spent.vida).toBe(2)
    const avisos = await beto.db.select<{ kind: string }>('events', { eq: { mesa_id: mesa, kind: 'skill_hit' } })
    expect(avisos.length).toBeGreaterThanOrEqual(1)
  })
})

describe('evoluciones (objetivo 25)', () => {
  test('árbol sin ciclos y evolución decidida por el máster', async () => {
    const [furiaII] = await master.db.insert<{ id: string }>('skills', { mesa_id: mesa, name: 'Furia II' })
    const [furiaIII] = await master.db.insert<{ id: string }>('skills', { mesa_id: mesa, name: 'Furia III' })
    await master.db.insert('skill_evolutions', { mesa_id: mesa, from_skill: furia, to_skill: furiaII!.id })
    await master.db.insert('skill_evolutions', { mesa_id: mesa, from_skill: furiaII!.id, to_skill: furiaIII!.id })
    await expect(master.db.insert('skill_evolutions', { mesa_id: mesa, from_skill: furiaIII!.id, to_skill: furia })).rejects.toMatchObject({ message: 'EVOLUCION_CICLO' })
    await expect(master.db.rpc('evolve_skill', { p_character_skill: furiaCs, p_to: furiaIII!.id })).rejects.toMatchObject({ message: 'NO_ES_EVOLUCION' })
    await expect(ana.db.rpc('evolve_skill', { p_character_skill: furiaCs, p_to: furiaII!.id })).rejects.toMatchObject({ message: 'NOT_MASTER' })
    await master.db.rpc('evolve_skill', { p_character_skill: furiaCs, p_to: furiaII!.id })
    expect(await cs(furiaCs)).toMatchObject({ skill_id: furiaII!.id, twenties: 0 })
  })
})
