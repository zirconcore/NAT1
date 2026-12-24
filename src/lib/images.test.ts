import { describe, expect, test } from 'vitest'
import { ENCUADRE_INICIAL, escalaBase, limitarEncuadre } from './images'

describe('encuadre del editor de imágenes', () => {
  test('con zoom 1 la imagen cubre el marco por su lado más corto', () => {
    expect(escalaBase({ w: 1000, h: 500 }, { w: 200, h: 200 })).toBe(0.4)
    expect(escalaBase({ w: 300, h: 900 }, { w: 300, h: 400 })).toBe(1)
  })

  test('el desplazamiento nunca deja bordes vacíos', () => {
    const img = { w: 1000, h: 500 }
    const marco = { w: 200, h: 200 }
    // A zoom 1 la imagen mide 400 × 200: se puede mover a lo ancho medio sobrante (100 px = 0,5 del marco), no a lo alto.
    const e = limitarEncuadre({ ...ENCUADRE_INICIAL, x: 3, y: -3 }, img, marco)
    expect(e.x).toBeCloseTo(0.5)
    expect(e.y).toBeCloseTo(0)
    // Con zoom 2 mide 800 × 400 y ya puede subir y bajar medio marco.
    const z = limitarEncuadre({ ...ENCUADRE_INICIAL, zoom: 2, y: -3 }, img, marco)
    expect(z.y).toBeCloseTo(-0.5)
  })

  test('el zoom queda entre 1 y 4', () => {
    const img = { w: 100, h: 100 }
    expect(limitarEncuadre({ ...ENCUADRE_INICIAL, zoom: 0.2 }, img, img).zoom).toBe(1)
    expect(limitarEncuadre({ ...ENCUADRE_INICIAL, zoom: 9 }, img, img).zoom).toBe(4)
  })
})
