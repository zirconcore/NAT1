import { describe, expect, test } from 'vitest'
import type { CambioHistorial } from '@/data/api'
import { describirCambio, diferencias, type NombresHistorial } from './historial-texto'

const nombres: NombresHistorial = {
  personaje: (id) => (id === 'pj1' ? 'Mordecai' : null),
  item: (id) => (id === 'it1' ? 'Poción de vida' : null),
  habilidad: (id) => (id === 'sk1' ? 'Furia' : null),
  recurso: (k) => ({ mana: 'Maná', vida: 'Vida' })[k] ?? k,
}
const cambio = (c: Partial<CambioHistorial>): CambioHistorial => ({
  id: 'h', mesa_id: 'm', actor_id: 'u', character_id: 'pj1', tabla: 'characters', fila_id: 'pj1', op: 'UPDATE',
  antes: null, despues: null, revertido_at: null, revertido_por: null, created_at: '2026-12-12T00:00:00Z', ...c,
})

describe('historial legible', () => {
  test('gasto y recuperación de recursos, clave por clave', () => {
    const c = cambio({ antes: { resource_spent: { mana: 1, vida: 5 }, updated_at: 'a' }, despues: { resource_spent: { mana: 4, vida: 2 }, updated_at: 'b' } })
    expect(diferencias(c)).toEqual([
      { campo: 'resource_spent', clave: 'mana', antes: 1, despues: 4 },
      { campo: 'resource_spent', clave: 'vida', antes: 5, despues: 2 },
    ])
    expect(describirCambio(c, nombres).texto).toBe('Mordecai: gastó 3 de Maná, recuperó 3 de Vida')
  })

  test('inventario: entregas y movimientos', () => {
    expect(describirCambio(cambio({ tabla: 'holdings', op: 'INSERT', despues: { item_id: 'it1', quantity: 2, character_id: 'pj1' } }), nombres).texto).toBe('Mordecai recibió Poción de vida ×2')
    const mover = cambio({ tabla: 'holdings', antes: { item_id: 'it1', location: 'inventario', quantity: 1 }, despues: { item_id: 'it1', location: 'baul', quantity: 1 } })
    expect(describirCambio(mover, nombres).texto).toBe('Mordecai movió Poción de vida al baúl')
  })

  test('contador de 20, notas y reglas', () => {
    expect(describirCambio(cambio({ tabla: 'character_skills', antes: { skill_id: 'sk1', twenties: 2 }, despues: { skill_id: 'sk1', twenties: 3 } }), nombres).texto).toBe(
      'Mordecai: contador de 20 de Furia pasa de 2 a 3',
    )
    expect(describirCambio(cambio({ tabla: 'notes', op: 'DELETE', antes: { title: 'Diario' } }), nombres).texto).toBe('Borró la nota «Diario»')
    expect(describirCambio(cambio({ tabla: 'mesas', character_id: null, antes: { closed_at: null }, despues: { closed_at: 'x' } }), nombres).texto).toBe('cerró la mesa')
  })
})
