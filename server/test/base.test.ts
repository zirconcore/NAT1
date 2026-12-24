// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Change } from '@/data/db'
import { migrar } from '../src/db/migrar.ts'
import { crearArnes, usuarioListo, type Arnes } from './arnes.ts'

let arnes: Arnes
beforeAll(async () => {
  arnes = await crearArnes()
}, 60_000)
afterAll(async () => {
  await arnes.cerrar()
})

const esperar = async (cond: () => boolean, ms = 3_000) => {
  const fin = Date.now() + ms
  while (!cond() && Date.now() < fin) await new Promise((r) => setTimeout(r, 20))
}

describe('migraciones y permisos de la base', () => {
  test('migrar dos veces no hace nada la segunda vez', async () => {
    expect(await migrar(arnes.base)).toEqual([])
    const [f] = await arnes.base.query<{ n: number }>("select count(*)::int as n from pg_trigger where tgname = 'avisar_cambio'")
    expect(f?.n).toBeGreaterThanOrEqual(22)
  })

  test('cada quien ve solo su perfil sin mesa compartida y nadie edita el de otro', async () => {
    const a = await usuarioListo(arnes)
    const b = await usuarioListo(arnes)
    expect((await a.db.select<{ id: string }>('profiles')).map((p) => p.id)).toEqual([a.id])
    expect(await a.db.update('profiles', { id: b.id }, { first_name: 'X' })).toEqual([])
  })

  test('los errores de la base llegan con su SQLSTATE', async () => {
    const a = await usuarioListo(arnes)
    await expect(a.db.update('profiles', { id: a.id }, { nickname: 'a' })).rejects.toMatchObject({ code: '23514' })
    await expect(a.db.rpc('join_mesa_by_code', { p_code: 'NOEXISTE' })).rejects.toMatchObject({ code: 'P0001', message: 'CODE_NOT_FOUND' })
  })

  test('numeric e int8 llegan como números de JS', async () => {
    const [f] = await arnes.base.query<{ n: unknown; b: unknown }>('select 1.50::numeric as n, 9::int8 as b')
    expect(f).toEqual({ n: 1.5, b: 9 })
  })
})

describe('tiempo real', () => {
  test('los miembros de la mesa reciben el aviso; un extraño no', async () => {
    const master = await usuarioListo(arnes)
    const jugador = await usuarioListo(arnes)
    const extrano = await usuarioListo(arnes)
    const mesa = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'En vivo' })
    await jugador.db.rpc('join_mesa_by_code', { p_code: mesa.code })

    const delJugador: Change[] = []
    const delExtrano: Change[] = []
    const quitarJ = jugador.db.subscribe({ table: 'mesas' }, (c) => delJugador.push(c))
    const quitarE = extrano.db.subscribe({ table: 'mesas' }, (c) => delExtrano.push(c))
    await esperar(() => arnes.hub.abiertas >= 2)

    await master.db.update('mesas', { id: mesa.id }, { name: 'En vivo (renombrada)' })
    await esperar(() => delJugador.length > 0)
    expect(delJugador).toContainEqual({ table: 'mesas', type: 'UPDATE', id: mesa.id })
    await new Promise((r) => setTimeout(r, 200))
    expect(delExtrano).toEqual([])

    quitarJ()
    quitarE()
    await esperar(() => arnes.hub.abiertas === 0)
    expect(arnes.hub.abiertas).toBe(0)
  })

  test('al expulsar a alguien, también le llega el aviso de su membresía', async () => {
    const master = await usuarioListo(arnes)
    const jugador = await usuarioListo(arnes)
    const mesa = await master.db.rpc<{ id: string; code: string }>('create_mesa', { p_name: 'Expulsión' })
    await jugador.db.rpc('join_mesa_by_code', { p_code: mesa.code })
    const recibidos: Change[] = []
    const quitar = jugador.db.subscribe({ table: 'mesa_members' }, (c) => recibidos.push(c))
    await esperar(() => arnes.hub.abiertas >= 1)
    await master.db.rpc('remove_member', { p_mesa: mesa.id, p_user: jugador.id })
    await esperar(() => recibidos.some((c) => c.type === 'DELETE'))
    expect(recibidos.some((c) => c.table === 'mesa_members' && c.type === 'DELETE')).toBe(true)
    quitar()
  })
})
