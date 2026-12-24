import { describe, expect, test } from 'vitest'
import { hexAHsv, hsvAHex, normalizarHex } from './color'

describe('colores', () => {
  test('hex y HSV van y vuelven sin perder el color', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#7b4fd6', '#f0cb7e', '#000000', '#ffffff']) {
      expect(hsvAHex(hexAHsv(hex))).toBe(hex)
    }
    expect(hexAHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 })
  })

  test('normaliza lo que se escribe a mano', () => {
    expect(normalizarHex('7B4FD6')).toBe('#7b4fd6')
    expect(normalizarHex(' #abcdef ')).toBe('#abcdef')
    expect(normalizarHex('#abc')).toBeNull()
    expect(normalizarHex('rojo')).toBeNull()
  })
})
