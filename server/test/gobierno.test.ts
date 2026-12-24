// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Personaje } from '@/data/api'
import { reminiscencia } from '@/domain/presets'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let local: Arnes
let dueno: Awaited<ReturnType<typeof usuarioListo>>
let co: Awaited<ReturnType<typeof usuarioListo>>
let jugador: Awaited<ReturnType<typeof usuarioListo>>
let mesa: string
let pj: Personaje

const todo12 = (): Record<string, number> => {
  const b: Record<string, number> = {}
  for (const p of reminiscencia.primaryStats) b[p.key] = 12
  if (reminiscencia.secondaryStats.enabled) for (const par of Object.values(reminiscencia.secondaryStats.map)) for (const s of par) b[s.key] = 12
  return b
}

beforeAll(async () => {
  local = await crearArnes()
  ;[dueno, co, jugador] = await Promise.all([usuarioListo(local), usuarioListo(local), usuarioListo(local)])
  const r = await dueno.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Crónicas' })
  mesa = r.id
  await co.db.rpc('join_mesa_by_code', { p_code: r.code })
  await jugador.db.rpc('join_mesa_by_code', { p_code: r.code })
  await dueno.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })
  ;[pj] = (await jugador.db.insert<Personaje>('characters', { mesa_id: mesa, user_id: jugador.id, name: 'Lira', base_stats: todo12() })) as [Personaje]
  await jugador.db.rpc('submit_character', { p_character: pj.id })
  await dueno.db.rpc('review_character', { p_character: pj.id, p_approve: true })
})
afterAll(async () => {
  await local.cerrar()
})

describe('varios másteres (objetivo 7)', () => {
  test('solo el máster principal nombra co-másteres, y estos tienen poderes de juego', async () => {
    await expect(co.db.rpc('set_member_master', { p_mesa: mesa, p_user: jugador.id, p_master: true })).rejects.toMatchObject({ message: 'NOT_MASTER' })
    await dueno.db.rpc('set_member_master', { p_mesa: mesa, p_user: co.id, p_master: true })
    // Ya es máster: ve el personaje, da XP y lee el historial; pero no administra másteres.
    expect((await co.db.select('characters', { eq: { id: pj.id } })).length).toBe(1)
    await co.db.rpc('award_xp', { p_mesa: mesa, p_targets: [{ character_id: pj.id }], p_amount: 100, p_reason: 'Prueba' })
    await expect(co.db.rpc('set_member_master', { p_mesa: mesa, p_user: jugador.id, p_master: true })).rejects.toMatchObject({ message: 'NOT_OWNER' })
    await expect(co.db.rpc('remove_member', { p_mesa: mesa, p_user: dueno.id })).rejects.toMatchObject({ message: 'NOT_OWNER' })
  })

  test('ceder el rol pide el nombre de la mesa y quien cede queda como co-máster', async () => {
    await expect(dueno.db.rpc('transfer_mesa', { p_mesa: mesa, p_user: co.id, p_confirm: 'otra' })).rejects.toMatchObject({ message: 'CONFIRM_MISMATCH' })
    await dueno.db.rpc('transfer_mesa', { p_mesa: mesa, p_user: co.id, p_confirm: ' crónicas ' })
    const [m] = await dueno.db.select<{ master_id: string }>('mesas', { eq: { id: mesa } })
    expect(m?.master_id).toBe(co.id)
    const miembros = await dueno.db.select<{ user_id: string; role: string }>('mesa_members', { eq: { mesa_id: mesa } })
    expect(miembros.find((x) => x.user_id === dueno.id)?.role).toBe('master')
    // Y lo devuelve para el resto de las pruebas.
    await co.db.rpc('transfer_mesa', { p_mesa: mesa, p_user: dueno.id, p_confirm: 'Crónicas' })
  })
})

describe('mesa cerrada (objetivo 6)', () => {
  test('nadie toca personajes; los másteres sí preparan contenido', async () => {
    await expect(jugador.db.rpc('set_mesa_open', { p_mesa: mesa, p_open: false })).rejects.toMatchObject({ message: 'NOT_MASTER' })
    await co.db.rpc('set_mesa_open', { p_mesa: mesa, p_open: false })
    await expect(jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: 3 })).rejects.toMatchObject({ message: 'MESA_CERRADA' })
    await expect(jugador.db.insert('notes', { mesa_id: mesa, author_id: jugador.id, character_id: pj.id, title: 'Diario' })).rejects.toMatchObject({ message: 'MESA_CERRADA' })
    await expect(dueno.db.rpc('award_xp', { p_mesa: mesa, p_targets: [{ character_id: pj.id }], p_amount: 5, p_reason: 'x' })).rejects.toMatchObject({ message: 'MESA_CERRADA' })
    // Preparar contenido sí se puede.
    await dueno.db.insert('npcs', { mesa_id: mesa, name: 'Guardián' })
    await dueno.db.insert('notes', { mesa_id: mesa, author_id: dueno.id, title: 'Plan de la sesión' })
    const [mesaCerrada] = await jugador.db.select<{ closed_at: string | null }>('mesas', { eq: { id: mesa } })
    expect(mesaCerrada?.closed_at).not.toBeNull()
    await dueno.db.rpc('set_mesa_open', { p_mesa: mesa, p_open: true })
    await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: 3 })
  })
})

describe('reglas editables (objetivo 8)', () => {
  test('quitar una ranura desequipa, y cambiar el reparto marca «por ajustar»', async () => {
    const [item] = await dueno.db.insert<{ id: string }>('items', { mesa_id: mesa, name: 'Casco viejo', tier: 'c', slot: 'casco', weight: 1, modifiers: [] })
    await dueno.db.rpc('grant', { p_mesa: mesa, p_recipients: [{ character_id: pj.id }], p_items: [{ item_id: item?.id, qty: 1 }] })
    const [h] = await jugador.db.select<{ id: string }>('holdings', { eq: { character_id: pj.id, item_id: item?.id } })
    await jugador.db.rpc('move_holding', { p_holding: h?.id, p_location: 'equipado' })

    const sinCasco = { ...reminiscencia, equipmentSlots: reminiscencia.equipmentSlots.filter((s) => s.key !== 'casco'), pointsTotal: reminiscencia.pointsTotal + 6 }
    await dueno.db.rpc('complete_setup', { p_mesa: mesa, p_config: sinCasco })
    const [despues] = await jugador.db.select<{ location: string; slot: string | null }>('holdings', { eq: { id: h?.id } })
    expect(despues).toMatchObject({ location: 'inventario', slot: null })
    const [lira] = await jugador.db.select<Personaje & { por_ajustar: boolean }>('characters', { eq: { id: pj.id } })
    expect(lira?.por_ajustar).toBe(true)
    // El jugador no se quita la marca; el máster sí, tras revisarlo.
    await expect(jugador.db.update('characters', { id: pj.id }, { por_ajustar: false })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
    await dueno.db.rpc('mark_character_reviewed', { p_character: pj.id })
    await dueno.db.rpc('complete_setup', { p_mesa: mesa, p_config: reminiscencia })
  })
})

describe('historial con editar y revertir (objetivo 9)', () => {
  type Fila = { id: string; actor_id: string; tabla: string; op: string; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; revertido_at: string | null }

  test('registra quién cambió qué; solo los másteres lo leen', async () => {
    await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'mana', p_delta: 4 })
    const filas = await dueno.db.select<Fila>('historial', { eq: { mesa_id: mesa, actor_id: jugador.id, tabla: 'characters' }, order: [['created_at', 'desc']] })
    expect(filas[0]?.despues?.resource_spent).toMatchObject({ mana: 4 })
    expect(await jugador.db.select('historial', { eq: { mesa_id: mesa } })).toEqual([])
  })

  test('revertir deja todo como estaba; si algo cambió después avisa del conflicto', async () => {
    await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'mana', p_delta: 2 })
    const [ultimo] = await dueno.db.select<Fila>('historial', { eq: { mesa_id: mesa, actor_id: jugador.id }, order: [['created_at', 'desc']], limit: 1 })
    await dueno.db.rpc('revert_change', { p_id: ultimo?.id })
    let [lira] = await dueno.db.select<Personaje>('characters', { eq: { id: pj.id } })
    expect(lira?.resource_spent).toMatchObject({ mana: 4 })
    await expect(dueno.db.rpc('revert_change', { p_id: ultimo?.id })).rejects.toMatchObject({ message: 'INVALID_STATE' })

    await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'mana', p_delta: 1 })
    const [a] = await dueno.db.select<Fila>('historial', { eq: { mesa_id: mesa, actor_id: jugador.id }, order: [['created_at', 'desc']], limit: 1 })
    await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'mana', p_delta: 1 })
    await expect(dueno.db.rpc('revert_change', { p_id: a?.id })).rejects.toMatchObject({ message: 'HISTORIAL_CONFLICTO' })
    await dueno.db.rpc('revert_change', { p_id: a?.id, p_forzar: true })
    ;[lira] = await dueno.db.select<Personaje>('characters', { eq: { id: pj.id } })
    expect(lira?.resource_spent).toMatchObject({ mana: 4 })
  })

  test('editar corrige solo lo que ese cambio tocó; revertir un alta la borra', async () => {
    await jugador.db.rpc('adjust_resource', { p_character: pj.id, p_key: 'vida', p_delta: 9 })
    const [cambio] = await dueno.db.select<Fila>('historial', { eq: { mesa_id: mesa, actor_id: jugador.id }, order: [['created_at', 'desc']], limit: 1 })
    await expect(dueno.db.rpc('edit_change', { p_id: cambio?.id, p_valores: { name: 'Otra' } })).rejects.toMatchObject({ message: 'INVALID_INPUT' })
    const gasto = { ...(cambio?.despues?.resource_spent as Record<string, number>), vida: 1 }
    await dueno.db.rpc('edit_change', { p_id: cambio?.id, p_valores: { resource_spent: gasto } })
    const [lira] = await dueno.db.select<Personaje>('characters', { eq: { id: pj.id } })
    expect(lira?.resource_spent).toMatchObject({ vida: 1 })

    await jugador.db.insert('notes', { mesa_id: mesa, author_id: jugador.id, character_id: pj.id, title: 'Diario' })
    const [alta] = await dueno.db.select<Fila>('historial', { eq: { mesa_id: mesa, tabla: 'notes', op: 'INSERT' }, order: [['created_at', 'desc']], limit: 1 })
    await dueno.db.rpc('revert_change', { p_id: alta?.id })
    expect(await jugador.db.select('notes', { eq: { character_id: pj.id } })).toEqual([])
    await expect(jugador.db.rpc('revert_change', { p_id: alta?.id })).rejects.toMatchObject({ message: 'NOT_MASTER' })
  })
})

describe('borrar la cuenta del máster principal', () => {
  test('con otro máster, la mesa pasa a ese máster en vez de borrarse', async () => {
    await dueno.db.rpc('set_member_master', { p_mesa: mesa, p_user: co.id, p_master: true })
    await dueno.app.auth.deleteAccount('clave-segura-123')
    const [m] = await co.db.select<{ master_id: string }>('mesas', { eq: { id: mesa } })
    expect(m?.master_id).toBe(co.id)
  })
})
