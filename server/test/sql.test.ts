// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { buildDelete, buildInsert, buildRpc, buildSelect, buildUpdate, ident } from '../src/db/sql.ts'

describe('constructor de SQL', () => {
  test('select con filtros, orden y límite parametrizados', () => {
    expect(buildSelect('mesas', { eq: { master_id: 'u1', archivada: null }, in: { id: ['a', 'b'] }, order: [['created_at', 'desc']], limit: 10 })).toEqual({
      text: 'select * from public."mesas" where "master_id" = $1 and "archivada" is null and "id" in ($2, $3) order by "created_at" desc limit $4',
      params: ['u1', 'a', 'b', 10],
    })
  })

  test('select de columnas concretas y "in" vacío', () => {
    expect(buildSelect('profiles', { columns: ['id', 'nickname'], in: { id: [] } })).toEqual({
      text: 'select "id", "nickname" from public."profiles" where false',
      params: [],
    })
  })

  test('insert de varias filas convierte objetos a JSON', () => {
    expect(buildInsert('templates', [{ name: 'A', config: { v: 1 } }, { name: 'B', config: { v: 2 } }])).toEqual({
      text: 'insert into public."templates" ("name", "config") values ($1, $2), ($3, $4) returning *',
      params: ['A', '{"v":1}', 'B', '{"v":2}'],
    })
  })

  test('insert exige las mismas columnas en todas las filas', () => {
    expect(() => buildInsert('t', [{ a: 1 }, { b: 2 }])).toThrow('Todas las filas deben tener las mismas columnas')
  })

  test('update exige un filtro', () => {
    expect(buildUpdate('profiles', { id: 'u1' }, { first_name: 'Ana' })).toEqual({
      text: 'update public."profiles" set "first_name" = $1 where "id" = $2 returning *',
      params: ['Ana', 'u1'],
    })
    expect(() => buildUpdate('profiles', {}, { first_name: 'Ana' })).toThrow('Una actualización necesita al menos un filtro')
  })

  test('delete exige un filtro', () => {
    expect(buildDelete('notes', { id: 'n1' })).toEqual({ text: 'delete from public."notes" where "id" = $1', params: ['n1'] })
    expect(() => buildDelete('notes', {})).toThrow('Un borrado necesita al menos un filtro')
  })

  test('rpc usa argumentos con nombre y devuelve un solo valor', () => {
    expect(buildRpc('join_mesa_by_code', { code: 'K7QXM2' })).toEqual({
      text: 'select public."join_mesa_by_code"("code" => $1) as result',
      params: ['K7QXM2'],
    })
  })

  test('rechaza identificadores peligrosos', () => {
    expect(() => ident('mesas; drop table x')).toThrow('Identificador no válido')
    expect(() => buildSelect('Mesas')).toThrow('Identificador no válido')
  })
})
