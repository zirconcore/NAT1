import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { DemoHoja } from './DemoHoja'

test('la hoja de ejemplo muestra a Sebastián calculado por el motor', () => {
  render(<DemoHoja />)
  expect(screen.getByRole('heading', { level: 1, name: 'Sebastián' })).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Fuerza', 'Destreza', 'Constitución', 'Inteligencia', 'Sabiduría', 'Apariencia',
  ])
  expect(screen.getByText('d20 + 9')).toBeInTheDocument()
  // La cifra actual va en su propio span (cuenta animada con GSAP).
  expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === '14 / 20')).toBeInTheDocument()
  expect(screen.getByText('17.750 / 23.000')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Secciones de la hoja' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sumar un veinte' })).toBeInTheDocument()
})
