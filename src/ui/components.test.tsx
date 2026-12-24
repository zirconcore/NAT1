import { render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { sebastianDemo } from '@/domain/fixtures/personajes'
import { reminiscencia } from '@/domain/presets/reminiscencia'
import { calcularHoja } from '@/domain/rules/sheet'
import { Button } from './Button'
import { Icon } from './Icon'
import { ResourceBar } from './ResourceBar'
import { SectionPanel } from './SectionPanel'
import { StatCard } from './StatCard'

const hoja = calcularHoja(reminiscencia, sebastianDemo)

describe('componentes base', () => {
  test('StatCard muestra la principal, su suma al dado y sus secundarias', () => {
    render(<StatCard linea={hoja.principales[3]!} />)
    const tarjeta = screen.getByRole('article')
    expect(within(tarjeta).getByRole('heading', { level: 3, name: 'Inteligencia' })).toBeInTheDocument()
    expect(within(tarjeta).getByText('INT')).toBeInTheDocument()
    expect(within(tarjeta).getByText('base 10')).toBeInTheDocument()
    expect(within(tarjeta).getByText('Conocimiento · 12')).toBeInTheDocument()
    expect(within(tarjeta).getByText('−1')).toBeInTheDocument()
  })

  test('ResourceBar muestra el actual sobre el máximo', () => {
    render(<ResourceBar recurso={hoja.recursos[0]!} />)
    expect(screen.getByText('Vida')).toBeInTheDocument()
    // La cifra actual va en su propio span (cuenta animada con GSAP).
  expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === '14 / 20')).toBeInTheDocument()
  })

  test('SectionPanel es una región con nombre', () => {
    render(
      <SectionPanel title="Armor class" icon="escudo" color="#b6c8da">
        <p>contenido</p>
      </SectionPanel>,
    )
    expect(screen.getByRole('region', { name: 'Armor class' })).toHaveTextContent('contenido')
  })

  test('Button es type="button" por defecto y mide al menos 44 px', () => {
    render(<Button variant="primary" color="#86d6e4">Sumar un veinte</Button>)
    const boton = screen.getByRole('button', { name: 'Sumar un veinte' })
    expect(boton).toHaveAttribute('type', 'button')
    expect(boton.className).toContain('min-h-11')
    expect(boton).toHaveStyle({ background: '#86d6e4' })
  })

  test('Icon es decorativo salvo que tenga etiqueta', () => {
    const { container } = render(<Icon name="vida" />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    render(<Icon name="mana" label="Maná" />)
    expect(screen.getByRole('img', { name: 'Maná' })).toBeInTheDocument()
  })
})
