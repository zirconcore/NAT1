// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { reminiscencia } from '@/domain/presets'
import { calcularHoja } from '@/domain/rules/sheet'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'
import type { Holding, Personaje } from '@/data/api'

let local: Arnes
let master: Awaited<ReturnType<typeof usuarioListo>>
let jugador: Awaited<ReturnType<typeof usuarioListo>>
let otro: Awaited<ReturnType<typeof usuarioListo>>
let extrano: Awaited<ReturnType<typeof usuarioListo>>
let mesa: string

const todo12 = (): Record<string, number> => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}

beforeAll(async () => {
  local = await crearArnes()
  ;[master, jugador, otro, extrano] = await Promise.all([usuarioListo(local), usuarioListo(local), usuarioListo(local), usuarioListo(local)])
  const r = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Reminiscencia' })
  mesa = r.id
  await jugador.db.rpc('join_mesa_by_code', { p_code: r.code })
  await otro.db.rpc('join_mesa_by_code', { p_code: r.code })
})
afterAll(async () => {
  await local.cerrar()
})

describe('glosarios: matriz de permisos (spec §7)', () => {
  test('máster CRUD; jugadores y extraños solo lo permitido', async () => {
    // Antes de configurar la mesa nadie puede crear personajes.
    await expect(jugador.db.insert('characters', { mesa_id: mesa, user_id: jugador.id, name: 'Temprano' })).rejects.toMatchObject({ code: '42501' })
    await master.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })

    const [skill] = await master.db.insert<{ id: string }>('skills', { mesa_id: mesa, name: 'Golpe sísmico', description: 'Onda de choque', cost_amount: 5, cost_resource: 'mana' })
    const [raza] = await master.db.insert<{ id: string }>('races', { mesa_id: mesa, name: 'Enano', stats: { fuerza: 14 } })
    const [npc] = await master.db.insert<{ id: string }>('npcs', { mesa_id: mesa, name: 'Bruja del pantano', level: 7 })
    const [nota] = await master.db.insert<{ id: string }>('notes', { mesa_id: mesa, author_id: master.id, title: 'Secreto', body: 'El rey miente' })
    const [mision] = await master.db.insert<{ id: string }>('missions', { mesa_id: mesa, name: 'Rescatar al herrero' })
    expect(skill && raza && npc && nota && mision).toBeTruthy()

    for (const t of ['skills', 'npcs', 'notes', 'missions', 'items']) {
      expect(await jugador.db.select(t, { eq: { mesa_id: mesa } }), `jugador lee ${t}`).toEqual([])
      expect(await extrano.db.select(t, { eq: { mesa_id: mesa } }), `extraño lee ${t}`).toEqual([])
    }
    expect((await jugador.db.select('races', { eq: { mesa_id: mesa } })).length).toBe(1)
    expect(await extrano.db.select('races', { eq: { mesa_id: mesa } })).toEqual([])
    await expect(jugador.db.insert('skills', { mesa_id: mesa, name: 'Trampa' })).rejects.toMatchObject({ code: '42501' })
    await expect(jugador.db.insert('races', { mesa_id: mesa, name: 'Trampa' })).rejects.toMatchObject({ code: '42501' })
    expect(await jugador.db.update('races', { id: raza?.id }, { name: 'Hackeada' })).toEqual([])
    await expect(jugador.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ npc_id: npc?.id }], p_skills: [skill?.id] })).rejects.toMatchObject({ message: 'NOT_MASTER' })
  })
})

describe('personaje: creación, aprobación y día a día (spec §14, recorrido principal)', () => {
  let pj: Personaje
  let espada: string
  test('crear con todo en 12, pedir cambios, reenviar y aprobar', async () => {
    ;[pj] = (await jugador.db.insert<Personaje>('characters', { mesa_id: mesa, user_id: jugador.id, name: 'Sebastián', title: 'el Errante', base_stats: { ...todo12(), fuerza: 13 } })) as [Personaje]
    await expect(jugador.db.insert('characters', { mesa_id: mesa, user_id: jugador.id, name: 'Otro' })).rejects.toMatchObject({ code: '23505' })
    await expect(jugador.db.rpc('submit_character', { p_character: pj.id })).rejects.toMatchObject({ message: 'POINTS_INVALID' })
    await jugador.db.update('characters', { id: pj.id }, { base_stats: todo12() })
    await jugador.db.insert('weaknesses', { mesa_id: mesa, character_id: pj.id, text: 'Le teme al agua' })
    await jugador.db.rpc('submit_character', { p_character: pj.id })
    // En revisión ya no puede cambiar los puntos ni aprobarse solo.
    await expect(jugador.db.update('characters', { id: pj.id }, { base_stats: { ...todo12(), fuerza: 30 } })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
    await expect(jugador.db.update('characters', { id: pj.id }, { status: 'approved' })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
    await expect(jugador.db.rpc('review_character', { p_character: pj.id, p_approve: true })).rejects.toMatchObject({ message: 'NOT_MASTER' })

    await expect(master.db.rpc('review_character', { p_character: pj.id, p_approve: false, p_comment: '' })).rejects.toMatchObject({ message: 'INVALID_INPUT' })
    await master.db.rpc('review_character', { p_character: pj.id, p_approve: false, p_comment: 'Agrega un título' })
    const [conCambios] = await jugador.db.select<Personaje>('characters', { eq: { id: pj.id } })
    expect(conCambios).toMatchObject({ status: 'changes_requested', review_comment: 'Agrega un título' })
    await jugador.db.update('characters', { id: pj.id }, { title: 'el Errante del Norte' })
    await jugador.db.rpc('submit_character', { p_character: pj.id })
    await master.db.rpc('review_character', { p_character: pj.id, p_approve: true })
    const [m] = await master.db.select<{ config_locked_at: string | null }>('mesas', { eq: { id: mesa } })
    expect(m?.config_locked_at).not.toBeNull()
    // Las reglas siguen editables después de aprobar (modificaciones, objetivo 8).
    await master.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })
    // El otro jugador solo ve nombre, título y nivel vía party.
    expect(await otro.db.select('characters', { eq: { id: pj.id } })).toEqual([])
    const grupo = await otro.db.rpc<{ name: string; level: number }[]>('party', { p_mesa: mesa })
    expect(grupo).toEqual([expect.objectContaining({ name: 'Sebastián', title: 'el Errante del Norte', level: 1 })])
    await expect(extrano.db.rpc('party', { p_mesa: mesa })).rejects.toMatchObject({ message: 'NOT_MEMBER' })
  })

  test('entrega atómica, equipar con validación de ranura y hoja calculada', async () => {
    const [item] = await master.db.insert<{ id: string }>('items', {
      mesa_id: mesa, name: 'Espada de hueso', tier: 'b', slot: 'arma_principal', weight: 3.5, modifiers: [{ target: 'stat:fuerza', value: 2 }],
    })
    espada = item?.id ?? ''
    const [casco] = await master.db.insert<{ id: string }>('items', { mesa_id: mesa, name: 'Casco', tier: 'c', slot: 'casco', weight: 2, modifiers: [] })
    const [skill] = await master.db.select<{ id: string }>('skills', { eq: { mesa_id: mesa } })
    await master.db.insert('item_skills', { item_id: espada, skill_id: skill?.id })

    // Atómica: si un ítem no es válido, no se entrega nada.
    await expect(master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pj.id }], p_items: [{ item_id: espada, qty: 1 }, { item_id: '00000000-0000-0000-0000-000000000000', qty: 1 }] })).rejects.toMatchObject({ message: 'INVALID_INPUT' })
    expect(await jugador.db.select('holdings', { eq: { character_id: pj.id } })).toEqual([])

    const r = await master.db.rpc<{ summary: string }>('grant', { p_mesa: mesa, p_recipients: [{ character_id: pj.id }], p_items: [{ item_id: espada, qty: 1 }, { item_id: casco?.id, qty: 2 }] })
    expect(r.summary).toContain('Espada de hueso ×1')
    await master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pj.id }], p_items: [{ item_id: casco?.id, qty: 1 }] })
    const holdings = await jugador.db.select<Holding>('holdings', { eq: { character_id: pj.id } })
    expect(holdings.map((h) => h.quantity).sort()).toEqual([1, 3])
    // El jugador ve el ítem que tiene, pero aún no la habilidad (no está equipado).
    expect((await jugador.db.select('items', { eq: { id: espada } })).length).toBe(1)
    expect(await jugador.db.select('skills', { eq: { id: skill?.id } })).toEqual([])
    const eventos = await jugador.db.select<{ kind: string }>('events', { eq: { recipient_id: jugador.id } })
    expect(eventos.filter((e) => e.kind === 'grant')).toHaveLength(2)

    const hEspada = holdings.find((h) => h.item_id === espada) as Holding
    const hCasco = holdings.find((h) => h.item_id === casco?.id) as Holding
    await expect(jugador.db.update('holdings', { id: hEspada.id }, { location: 'equipado', slot: 'arma_principal' })).resolves.toEqual([])
    await expect(jugador.db.rpc('move_holding', { p_holding: hEspada.id, p_location: 'equipado', p_slot: 'casco' })).rejects.toMatchObject({ message: 'SLOT_MISMATCH' })
    await jugador.db.rpc('move_holding', { p_holding: hEspada.id, p_location: 'equipado' })
    await jugador.db.rpc('move_holding', { p_holding: hCasco.id, p_location: 'equipado' })
    const despues = await jugador.db.select<Holding>('holdings', { eq: { character_id: pj.id } })
    expect(despues.filter((h) => h.location === 'equipado').map((h) => h.slot).sort()).toEqual(['arma_principal', 'casco'])
    expect(despues.find((h) => h.item_id === casco?.id && h.location === 'inventario')?.quantity).toBe(2)
    expect((await jugador.db.select('skills', { eq: { id: skill?.id } })).length).toBe(1)
    // Guardar en el baúl y volver: se juntan los montones.
    const cascoInv = despues.find((h) => h.item_id === casco?.id && h.location === 'inventario') as Holding
    await jugador.db.rpc('move_holding', { p_holding: cascoInv.id, p_location: 'baul' })
    const cascoEq = despues.find((h) => h.item_id === casco?.id && h.location === 'equipado') as Holding
    await jugador.db.rpc('move_holding', { p_holding: cascoEq.id, p_location: 'baul' })
    expect((await jugador.db.select<Holding>('holdings', { eq: { character_id: pj.id, location: 'baul' } }))[0]?.quantity).toBe(3)

    // Hoja: FUE 3 y Ataque d20 + 4 (spec §14 paso 7).
    const equipados = [{ slot: 'arma_principal', modifiers: [{ target: 'stat:fuerza', value: 2 }] }]
    const hoja = calcularHoja(reminiscencia, { xp: 0, base: todo12(), equipados, buffs: {}, gastos: {}, maximos: {}, habilidadesSecundarias: [] })
    expect(hoja.principales.find((p) => p.key === 'fuerza')?.sumaAlDado).toBe(3)
    expect(hoja.ac.find((a) => a.key === 'ataque')).toMatchObject({ esTirada: true, total: 4 })
  })

  test('XP, subida de nivel, recursos, veintes y negocio', async () => {
    const r = await master.db.rpc<{ level: number; level_up: boolean }[]>('award_xp', { p_mesa: mesa, p_targets: [{ character_id: pj.id }], p_amount: 17750, p_reason: 'Fin del arco' })
    expect(r).toEqual([expect.objectContaining({ level: 5, level_up: true })])
    const eventos = await jugador.db.select<{ kind: string; payload: { level?: number } }>('events', { eq: { recipient_id: jugador.id } })
    expect(eventos.find((e) => e.kind === 'level_up')?.payload.level).toBe(5)
    const xp = await jugador.db.select<{ amount: number }>('xp_entries', { eq: { character_id: pj.id } })
    expect(xp.reduce((s, e) => s + e.amount, 0)).toBe(17750)

    expect(await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: 5 })).toBe(5)
    expect(await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: -9 })).toBe(0)
    expect(await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: 5 })).toBe(5)
    await expect(jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'oro', p_delta: 1 })).rejects.toMatchObject({ message: 'INVALID_INPUT' })
    await expect(otro.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: 1 })).rejects.toMatchObject({ message: 'FORBIDDEN' })
    await expect(jugador.db.update('characters', { id: pj.id }, { resource_spent: { vida: 0 } })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
    // Los buffos ya no los pone el jugador: salen de los efectos del máster (objetivo 19).
    await expect(jugador.db.update('characters', { id: pj.id }, { buffs: { 'stat:fuerza': 1 } })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })

    const [skill] = await master.db.select<{ id: string }>('skills', { eq: { mesa_id: mesa } })
    await master.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pj.id }], p_skills: [skill?.id] })
    const [cs] = await jugador.db.select<{ id: string }>('character_skills', { eq: { character_id: pj.id } })
    for (let i = 1; i <= 10; i++) expect(await jugador.db.rpc('add_twenty', { p_character_skill: cs?.id })).toBe(i)
    const avisos = await master.db.select<{ kind: string }>('events', { eq: { mesa_id: mesa, kind: 'skill_ready' } })
    expect(avisos).toHaveLength(1)
    await master.db.rpc('improve_skill', { p_character_skill: cs?.id, p_dice_bonus: 2, p_description: 'Ahora aturde' })
    const [mejorada] = await jugador.db.select<{ twenties: number; dice_bonus: number; enchantment: string }>('character_skills', { eq: { id: cs?.id } })
    expect(mejorada).toMatchObject({ twenties: 0, dice_bonus: 2, enchantment: 'Ahora aturde' })

    await jugador.db.insert('business_entries', { mesa_id: mesa, character_id: pj.id, amount: 1000, note: 'Venta de pieles' })
    expect((await jugador.db.select('business_entries', { eq: { character_id: pj.id } })).length).toBe(1)
    expect(await otro.db.select('business_entries', { eq: { character_id: pj.id } })).toEqual([])
    // Ya aprobado: la debilidad no se puede borrar ni agregar.
    await expect(jugador.db.insert('weaknesses', { mesa_id: mesa, character_id: pj.id, text: 'Nueva' })).rejects.toMatchObject({ code: '42501' })
  })

  test('conocidos, notas del personaje, misiones y expulsión', async () => {
    const [npc] = await master.db.select<{ id: string }>('npcs', { eq: { mesa_id: mesa } })
    await master.db.insert('relationships', { mesa_id: mesa, from_character_id: pj.id, to_npc_id: npc?.id, affinity: 'enemistad', note: 'Le robó' })
    await jugador.db.insert('relationships', { mesa_id: mesa, from_character_id: pj.id, to_name: 'Tabernero', affinity: 'amistad' })
    await expect(jugador.db.insert('relationships', { mesa_id: mesa, from_character_id: pj.id, to_npc_id: npc?.id })).rejects.toMatchObject({ code: '42501' })
    const conocidos = await jugador.db.select<{ target_label: string }>('relationships', { eq: { from_character_id: pj.id } })
    expect(conocidos.map((c) => c.target_label).sort()).toEqual(['Bruja del pantano', 'Tabernero'])

    await jugador.db.insert('notes', { mesa_id: mesa, author_id: jugador.id, character_id: pj.id, title: 'Diario', body: 'Día 1' })
    expect((await master.db.select('notes', { eq: { character_id: pj.id } })).length).toBe(1)
    expect((await jugador.db.select('notes', { eq: { mesa_id: mesa } })).length).toBe(1)

    const [mision] = await master.db.select<{ id: string }>('missions', { eq: { mesa_id: mesa } })
    await master.db.rpc('assign_mission', { p_mission: mision?.id, p_characters: [pj.id] })
    expect((await jugador.db.select('missions', { eq: { mesa_id: mesa } })).length).toBe(1)
    expect(await otro.db.select('missions', { eq: { mesa_id: mesa } })).toEqual([])

    await master.db.rpc('remove_member', { p_mesa: mesa, p_user: jugador.id })
    const [archivado] = await master.db.select<Personaje>('characters', { eq: { id: pj.id } })
    expect(archivado?.archived_at).not.toBeNull()
    expect(await jugador.db.select('characters', { eq: { id: pj.id } })).toEqual([])
  })
})
