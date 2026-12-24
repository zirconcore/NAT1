// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { contraste, mezclar } from './contrast'
import { base, resourceColors, sectionColors, statPalette, statusColors } from './tokens'

const superficies = [base.bg, base.surface1, base.surface2, base.surfaceSidebar]
const textos = {
  text: base.text,
  textSoft: base.textSoft,
  textMuted: base.textMuted,
  ...Object.fromEntries(statPalette.map((c) => [`ink-${c.nombre}`, c.ink])),
  ...Object.fromEntries(Object.entries(resourceColors).map(([k, c]) => [`ink-${k}`, c.ink])),
  ...sectionColors,
  ...statusColors,
}

describe('contraste del tema Forja (WCAG 2.2 AA)', () => {
  test('contraste() reproduce valores conocidos', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contraste('#f0ebe6', '#151315')).toBeCloseTo(15.6, 1)
  })

  test.each(Object.entries(textos))('%s se lee sobre todas las superficies (≥ 4,5:1)', (_nombre, color) => {
    for (const s of superficies) expect(contraste(color, s)).toBeGreaterThanOrEqual(4.5)
  })

  test.each(statPalette.map((c) => [c.nombre, c] as const))('la tinta de %s se lee sobre su propio tinte', (_n, c) => {
    const fondo = mezclar(base.bg, c.tone, 0.07)
    expect(contraste(c.ink, fondo)).toBeGreaterThanOrEqual(4.5)
    expect(contraste(base.textSoft, fondo)).toBeGreaterThanOrEqual(4.5)
  })

  test('las barras se distinguen de su pista (≥ 3:1)', () => {
    for (const c of [...Object.values(resourceColors).map((r) => r.fill), ...statPalette.map((s) => s.tone)]) {
      expect(contraste(c, base.track)).toBeGreaterThanOrEqual(3)
    }
  })

  test('el texto oscuro se lee sobre los botones de color', () => {
    for (const c of Object.values(sectionColors)) expect(contraste(base.bg, c)).toBeGreaterThanOrEqual(4.5)
  })

  test('index.css declara los mismos valores que tokens.ts', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
    const esperados: [string, string][] = [
      ['--color-bg', base.bg], ['--color-sidebar', base.surfaceSidebar], ['--color-surface-1', base.surface1],
      ['--color-surface-2', base.surface2], ['--color-line', base.border], ['--color-track', base.track],
      ['--color-text', base.text], ['--color-text-soft', base.textSoft], ['--color-text-muted', base.textMuted],
      ...statPalette.flatMap((c): [string, string][] => [[`--color-${c.nombre}`, c.tone], [`--color-${c.nombre}-ink`, c.ink]]),
      ...Object.entries(resourceColors).flatMap(([k, c]): [string, string][] => [[`--color-${k}`, c.fill], [`--color-${k}-ink`, c.ink]]),
      ['--color-bronce', sectionColors.equipo], ['--color-acero', sectionColors.armorClass],
    ]
    for (const [variable, valor] of esperados) expect(css).toContain(`${variable}: ${valor};`)
  })
})
