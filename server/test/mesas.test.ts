// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { dnd5e, reminiscencia } from '@/domain/presets'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let local: Arnes
beforeAll(async () => {
  local = await crearArnes()
})
afterAll(async () => {
  await local.cerrar()
})

describe('mesas, código e invitaciones (spec §5)', () => {
  test('crear, unirse por código y ver la mesa solo si eres miembro', async () => {
    const master = await usuarioListo(local)
    const jugador = await usuarioListo(local)
    const extrano = await usuarioListo(local)
    const { id, code } = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Reminiscencia' })
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/)
    expect(await extrano.db.select('mesas', { eq: { id } })).toEqual([])

    await expect(jugador.db.rpc('join_mesa_by_code', { p_code: 'ZZZ-ZZZ' })).rejects.toMatchObject({ message: 'CODE_NOT_FOUND' })
    const visible = `${code.slice(0, 3)}-${code.slice(3).toLowerCase()}`
    expect(await jugador.db.rpc('join_mesa_by_code', { p_code: visible })).toBe(id)
    await expect(jugador.db.rpc('join_mesa_by_code', { p_code: code })).rejects.toMatchObject({ message: 'ALREADY_MEMBER' })
    expect((await jugador.db.select('mesas', { eq: { id } })).length).toBe(1)

    // El máster recibe el aviso y ahora ve el perfil del jugador; el extraño no.
    const eventos = await master.db.select<{ kind: string; payload: { nickname: string } }>('events', { eq: { mesa_id: id } })
    expect(eventos.map((e) => e.kind)).toContain('member_joined')
    expect((await master.db.select('profiles', { eq: { id: jugador.id } })).length).toBe(1)
    expect((await extrano.db.select('profiles', { eq: { id: jugador.id } })).length).toBe(0)

    // Solo el máster regenera el código y expulsa.
    await expect(jugador.db.rpc('regenerate_code', { p_mesa: id })).rejects.toMatchObject({ message: 'NOT_MASTER' })
    const nuevo = await master.db.rpc<string>('regenerate_code', { p_mesa: id })
    expect(nuevo).not.toBe(code)
    await expect(master.db.rpc('remove_member', { p_mesa: id, p_user: master.id })).rejects.toMatchObject({ message: 'CANNOT_REMOVE_SELF' })
    await master.db.rpc('remove_member', { p_mesa: id, p_user: jugador.id })
    expect(await jugador.db.select('mesas', { eq: { id } })).toEqual([])
  })

  test('invitar por nick o correo, bandeja y respuesta', async () => {
    const master = await usuarioListo(local)
    const ana = await usuarioListo(local)
    const beto = await usuarioListo(local)
    const { id } = await master.db.rpc<{ id: string }>('create_mesa', { p_name: 'Campaña' })
    await expect(master.db.rpc('invite_player', { p_mesa: id, p_target: 'nadie_aqui' })).rejects.toMatchObject({ message: 'USER_NOT_FOUND' })
    await expect(ana.db.rpc('invite_player', { p_mesa: id, p_target: beto.nickname })).rejects.toMatchObject({ message: 'NOT_MASTER' })

    const invAna = await master.db.rpc<string>('invite_player', { p_mesa: id, p_target: ana.nickname.toUpperCase() })
    await expect(master.db.rpc('invite_player', { p_mesa: id, p_target: ana.email })).rejects.toMatchObject({ message: 'INVITATION_PENDING' })
    const invBeto = await master.db.rpc<string>('invite_player', { p_mesa: id, p_target: beto.email })

    const bandeja = await ana.db.rpc<{ id: string; mesa_name: string; by: string }[]>('my_invitations')
    expect(bandeja).toEqual([expect.objectContaining({ id: invAna, mesa_name: 'Campaña', by: master.nickname })])
    expect((await master.db.rpc<unknown[]>('mesa_invitations', { p_mesa: id })).length).toBe(2)
    // Beto no puede responder la invitación de Ana.
    await expect(beto.db.rpc('respond_invitation', { p_invitation: invAna, p_accept: true })).rejects.toMatchObject({ message: 'NOT_FOUND' })

    expect(await ana.db.rpc('respond_invitation', { p_invitation: invAna, p_accept: true })).toBe(id)
    await beto.db.rpc('respond_invitation', { p_invitation: invBeto, p_accept: false })
    expect((await ana.db.select('mesas', { eq: { id } })).length).toBe(1)
    expect(await beto.db.select('mesas', { eq: { id } })).toEqual([])
    expect(await ana.db.rpc('my_invitations')).toEqual([])

    // Revocar una invitación nueva.
    const otra = await master.db.rpc<string>('invite_player', { p_mesa: id, p_target: beto.nickname })
    await master.db.rpc('revoke_invitation', { p_invitation: otra })
    expect(await beto.db.rpc('my_invitations')).toEqual([])
  })
})

describe('configuración y plantillas (spec §4.2 y §10)', () => {
  test('el máster guarda cada preset; el jugador no puede tocar la configuración', async () => {
    const master = await usuarioListo(local)
    const jugador = await usuarioListo(local)
    const { id, code } = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Presets' })
    await jugador.db.rpc('join_mesa_by_code', { p_code: code })

    for (const config of [reminiscencia, dnd5e]) {
      await master.db.rpc('complete_setup', { p_mesa: id, p_config: config })
      const [m] = await master.db.select<{ config: unknown; setup_completed_at: string | null }>('mesas', { eq: { id } })
      expect(m?.config).toEqual(config)
      expect(m?.setup_completed_at).not.toBeNull()
    }
    await expect(master.db.rpc('complete_setup', { p_mesa: id, p_config: { version: 2 } })).rejects.toMatchObject({ message: 'CONFIG_INVALID' })
    await expect(jugador.db.rpc('complete_setup', { p_mesa: id, p_config: reminiscencia })).rejects.toMatchObject({ message: 'NOT_MASTER' })
    // Ni el máster puede cambiar la configuración sin la RPC; el jugador no puede editar la mesa.
    await expect(master.db.update('mesas', { id }, { config: reminiscencia })).rejects.toMatchObject({ message: 'FORBIDDEN_FIELD' })
    expect(await jugador.db.update('mesas', { id }, { name: 'Hackeada' })).toEqual([])
    const [renombrada] = await master.db.update<{ name: string }>('mesas', { id }, { name: 'Presets 2' })
    expect(renombrada?.name).toBe('Presets 2')
  })

  test('guardar como plantilla: solo la ve su dueño', async () => {
    const master = await usuarioListo(local)
    const otro = await usuarioListo(local)
    const { id } = await master.db.rpc<{ id: string }>('create_mesa', { p_name: 'Con plantilla' })
    const r = await master.db.rpc<{ template_id: string }>('complete_setup', {
      p_mesa: id,
      p_config: reminiscencia,
      p_save_as: 'Mi Reminiscencia',
      p_base: 'reminiscencia',
    })
    expect(r.template_id).toBeTruthy()
    expect((await master.db.select<{ name: string }>('templates')).map((t) => t.name)).toEqual(['Mi Reminiscencia'])
    expect(await otro.db.select('templates')).toEqual([])
    await expect(master.db.insert('templates', { owner_id: master.id, name: 'Mala', base: 'custom', config: { version: 1 } })).rejects.toMatchObject({ code: '42501' })
  })
})
