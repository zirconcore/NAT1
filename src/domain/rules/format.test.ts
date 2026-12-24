import { expect, test } from 'vitest'
import { formatoAC, formatoBono, formatoNumero } from './format'

test('formatoBono usa signo y el menos tipográfico', () => {
  expect([3, 0, -1].map(formatoBono)).toEqual(['+3', '+0', '−1'])
})

test('formatoAC distingue tiradas de valores fijos', () => {
  expect(formatoAC({ esTirada: false, total: 12 })).toBe('12')
  expect(formatoAC({ esTirada: true, total: 9 })).toBe('d20 + 9')
  expect(formatoAC({ esTirada: true, total: -1 })).toBe('d20 − 1')
})

test('formatoNumero agrupa miles con punto', () => {
  expect(formatoNumero(17750)).toBe('17.750')
  expect(formatoNumero(5250)).toBe('5.250')
  expect(formatoNumero(342000)).toBe('342.000')
})
