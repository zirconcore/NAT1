import { describe, expect, test } from 'vitest'
import { sebastianDemo, sebastianExcel } from '../fixtures/personajes'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { validarPuntos } from './validation'

const mensajes = (base: Record<string, number>, config = reminiscencia) => validarPuntos(config, base).map((e) => e.mensaje)

describe('validarPuntos', () => {
  test('el caso del Excel y el de la demo son válidos (72 y 144)', () => {
    expect(validarPuntos(reminiscencia, sebastianExcel.base)).toEqual([])
    expect(validarPuntos(reminiscencia, sebastianDemo.base)).toEqual([])
  })

  test('avisa cuántos puntos faltan o sobran, en singular y plural', () => {
    expect(mensajes({ ...sebastianExcel.base, fuerza: 9, estamina: 9, musculatura: 9 })).toContain('Te faltan 3 puntos')
    expect(mensajes({ ...sebastianExcel.base, fuerza: 11, estamina: 11, musculatura: 11 })).toContain('Te falta 1 punto')
    expect(mensajes({ ...sebastianExcel.base, fuerza: 13, estamina: 13, musculatura: 13 })).toContain('Te pasaste por 1 punto')
  })

  test('cada par de secundarias suma el doble de su principal', () => {
    const errores = validarPuntos(reminiscencia, { ...sebastianExcel.base, estamina: 10 })
    expect(errores).toContainEqual({ campo: 'pareja:fuerza', mensaje: 'Estamina y Musculatura deben sumar 24 (llevan 22)' })
  })

  test('una secundaria no puede quedar en 0', () => {
    expect(mensajes({ ...sebastianExcel.base, estamina: 0, musculatura: 24 })).toContain('Estamina debe ser al menos 1')
  })

  test('respeta el rango de creación (5e: 8 a 15)', () => {
    const base = { fuerza: 16, destreza: 12, constitucion: 12, inteligencia: 12, sabiduria: 12, carisma: 8 }
    expect(validarPuntos(dnd5e, base)).toEqual([{ campo: 'stat:fuerza', mensaje: 'Fuerza debe estar entre 8 y 15' }])
  })

  test('pide un número entero si falta una principal', () => {
    const { fuerza: _omitida, ...sinFuerza } = sebastianExcel.base
    expect(mensajes(sinFuerza)).toContain('Asigna un número entero a Fuerza')
  })
})
