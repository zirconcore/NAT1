import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { Combobox, filtrarOpciones, MultiCombobox } from './Combobox'

afterEach(cleanup)

const OPCIONES = [
  { value: 'fue', label: 'Fuerza', hint: 'FUE' },
  { value: 'des', label: 'Destreza', hint: 'DES' },
  { value: 'pocion', label: 'Poción de vida' },
  { value: 'fuego', label: 'Bola de fuego' },
]

describe('filtrarOpciones', () => {
  test('ignora tildes y mayúsculas, y pone primero las que empiezan igual', () => {
    expect(filtrarOpciones(OPCIONES, 'POCION').map((o) => o.value)).toEqual(['pocion'])
    expect(filtrarOpciones(OPCIONES, 'fue').map((o) => o.value)).toEqual(['fue', 'fuego'])
    // La abreviatura también cuenta.
    expect(filtrarOpciones(OPCIONES, 'des').map((o) => o.value)).toEqual(['des'])
  })
})

function Uno({ onCreate }: { onCreate?: (t: string) => void }) {
  const [v, setV] = useState<string | null>(null)
  return (
    <>
      <Combobox label="Estadística" options={OPCIONES} value={v} onChange={setV} {...(onCreate ? { onCreate } : {})} />
      <output>{v ?? 'nada'}</output>
    </>
  )
}

describe('Combobox', () => {
  test('se escribe, se navega con flechas y se elige con Enter', () => {
    render(<Uno />)
    const campo = screen.getByRole('combobox', { name: 'Estadística' })
    fireEvent.focus(campo)
    fireEvent.change(campo, { target: { value: 'fue' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['FuerzaFUE', 'Bola de fuego'])
    fireEvent.keyDown(campo, { key: 'ArrowDown' })
    fireEvent.keyDown(campo, { key: 'Enter' })
    expect(screen.getByText('fuego')).toBeInTheDocument()
  })

  test('si no existe, ofrece crearlo como primera opción', () => {
    const crear = vi.fn()
    render(<Uno onCreate={crear} />)
    const campo = screen.getByRole('combobox', { name: 'Estadística' })
    fireEvent.focus(campo)
    fireEvent.change(campo, { target: { value: 'Carisma' } })
    const primera = screen.getAllByRole('option')[0]!
    expect(primera).toHaveTextContent('Crear «Carisma»')
    fireEvent.click(primera)
    expect(crear).toHaveBeenCalledWith('Carisma')
  })
})

function Varios() {
  const [v, setV] = useState<string[]>(['fue'])
  return <MultiCombobox label="Mejora" options={OPCIONES} values={v} onChange={setV} />
}

describe('MultiCombobox', () => {
  test('agrega y quita etiquetas, y no repite las elegidas', () => {
    render(<Varios />)
    const campo = screen.getByRole('combobox', { name: 'Mejora' })
    fireEvent.focus(campo)
    fireEvent.change(campo, { target: { value: 'fu' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Bola de fuego'])
    fireEvent.keyDown(campo, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Quitar Bola de fuego' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Fuerza' }))
    expect(screen.queryByRole('button', { name: 'Quitar Fuerza' })).toBeNull()
  })
})
