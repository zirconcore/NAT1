import type { ReactNode } from 'react'
import { TIPOS_CATEGORIA, abreviar, hexDe, type TemplateConfig } from '@/domain/rules/config'
import { formatoBono } from '@/domain/rules/format'
import { formatoMoneda } from '@/domain/rules/moneda'
import { tablaModificadores } from '@/domain/rules/modifiers'
import { Button } from '@/ui/Button'
import { ColorSelect } from '@/ui/ColorPicker'
import { CheckboxField, SelectField, TextArea, TextField } from '@/ui/form'
import { claveUnica } from './editar'

type Set = (c: TemplateConfig) => void

export const NOMBRE_TIPO: Record<(typeof TIPOS_CATEGORIA)[number], string> = {
  equipable: 'Equipable (va en una ranura y da bonos)',
  consumible: 'Consumible (se usa y se gasta)',
  documento: 'Documento (tiene contenido para leer)',
  comun: 'Común (solo se guarda)',
}

function Bloque({ titulo, children, ayuda }: { titulo: string; children: ReactNode; ayuda?: ReactNode }) {
  return (
    <section className="mb-5 flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div>
        <h3 className="m-0 font-display text-lg font-semibold">{titulo}</h3>
        {ayuda ? <p className="m-0 mt-1 text-sm text-text-muted">{ayuda}</p> : null}
      </div>
      {children}
    </section>
  )
}

function Quitar({ onClick, que, disabled }: { onClick: () => void; que: string; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="min-h-11 self-end rounded-control px-3 text-sm font-semibold text-[#f49a96] hover:bg-surface-2 disabled:opacity-40">
      Quitar<span className="sr-only"> {que}</span>
    </button>
  )
}

/** Agrega un color a la paleta y devuelve su clave (para «Nuevo…» del selector de color). */
export function agregarColor(c: TemplateConfig, color: { name: string; hex: string }): { config: TemplateConfig; key: string } {
  const existe = c.palette.find((p) => p.hex.toLowerCase() === color.hex.toLowerCase())
  if (existe) return { config: c, key: existe.key }
  const key = claveUnica(color.name || 'color', c.palette.map((p) => p.key))
  return { config: { ...c, palette: [...c.palette, { key, name: color.name.trim() || 'Color', hex: color.hex.toLowerCase() }] }, key }
}

/** Tabla de 1 a 30 debajo de la opción de bonificador; marca los huecos de los rangos. */
export function TablaModificadores({ c }: { c: TemplateConfig }) {
  const filas = tablaModificadores(c, 1, 30)
  const huecos = filas.filter((f) => f.mod === null).length
  return (
    <div>
      {huecos > 0 ? (
        <p role="alert" className="m-0 mb-2 text-sm font-semibold text-[#f49a96]">
          {huecos} valor(es) sin rango: se les aplica el bonificador del rango más cercano.
        </p>
      ) : null}
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse text-center text-sm tabular" aria-label="Bonificador por puntos, de 1 a 30">
          <tbody>
            {[0, 1, 2].map((fila) => (
              <tr key={fila}>
                {filas.slice(fila * 10, fila * 10 + 10).map((f) => (
                  <td key={f.puntos} className={`border border-line px-1 py-1 ${f.mod === null ? 'bg-[#f49a96]/15 text-[#f49a96]' : ''}`}>
                    <span className="block text-xs text-text-muted">{f.puntos}</span>
                    <span className="block font-bold">{f.mod === null ? 'sin rango' : formatoBono(f.mod)}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Selector de color con la paleta de la mesa; «Nuevo…» guarda el color en la paleta. */
export function ColorDePaleta({ c, set, label, valor, alCambiar }: { c: TemplateConfig; set: Set; label: string; valor: string; alCambiar: (key: string, config: TemplateConfig) => TemplateConfig }) {
  return (
    <ColorSelect
      label={label}
      palette={c.palette}
      value={valor}
      onChange={(key) => set(alCambiar(key, c))}
      onCrear={(color) => {
        const r = agregarColor(c, color)
        set(alCambiar(r.key, r.config))
        return r.key
      }}
    />
  )
}

export function PasoCategorias({ c, set }: { c: TemplateConfig; set: Set }) {
  const lista = c.itemCategories
  const setLista = (itemCategories: typeof lista) => set({ ...c, itemCategories })
  return (
    <Bloque titulo="Categorías de ítems" ayuda="El tipo decide qué campos pide el formulario de cada ítem. También puedes crear categorías desde el formulario de ítem.">
      {lista.map((x, i) => (
        <div key={x.key} className="grid gap-2 sm:grid-cols-[1fr_18rem_auto]">
          <TextField label={`Categoría ${i + 1}`} value={x.name} onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
          <SelectField
            label="Tipo de formulario"
            value={x.kind}
            onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, kind: e.target.value as typeof x.kind } : y)))}
            options={TIPOS_CATEGORIA.map((t) => ({ value: t, label: NOMBRE_TIPO[t] }))}
          />
          <Quitar que={x.name} disabled={lista.length <= 1} onClick={() => setLista(lista.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div>
        <Button onClick={() => setLista([...lista, { key: claveUnica('categoria', lista.map((y) => y.key)), name: 'Nueva categoría', kind: 'comun' }])}>Agregar categoría</Button>
      </div>
    </Bloque>
  )
}

export function PasoEstados({ c, set }: { c: TemplateConfig; set: Set }) {
  const lista = c.conditions
  const setLista = (conditions: typeof lista) => set({ ...c, conditions })
  const recursos = c.resources.map((r) => ({ value: r.key, label: r.name }))
  return (
    <Bloque titulo="Estados alterados" ayuda="Las pociones y habilidades los aplican o los quitan. El daño por turno se cobra al empezar cada turno del afectado.">
      {lista.length === 0 ? <p className="m-0 text-text-muted">Sin estados. Agrega el primero.</p> : null}
      {lista.map((x, i) => (
        <fieldset key={x.key} className="m-0 flex flex-col gap-2 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold" style={{ color: x.color }}>
            {x.name || `Estado ${i + 1}`}
          </legend>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <TextField label="Nombre" value={x.name} onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
            <Quitar que={x.name} onClick={() => setLista(lista.filter((_, j) => j !== i))} />
          </div>
          <TextArea label="Descripción" value={x.description} maxLength={300} onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)))} />
          <ColorDePaleta
            c={c}
            set={set}
            label="Color"
            valor={c.palette.find((p) => p.hex.toLowerCase() === x.color.toLowerCase())?.key ?? ''}
            alCambiar={(key, cfg) => ({ ...cfg, conditions: cfg.conditions.map((y, j) => (j === i ? { ...y, color: hexDe(cfg, key) } : y)) })}
          />
          <CheckboxField
            label="Daño o curación por turno"
            checked={Boolean(x.perTurn)}
            onChange={(e) =>
              setLista(lista.map((y, j) => (j === i ? (e.target.checked ? { ...y, perTurn: { resource: c.resources[0]?.key ?? '', amount: -1 } } : { key: y.key, name: y.name, description: y.description, color: y.color }) : y)))
            }
          />
          {x.perTurn ? (
            <div className="grid grid-cols-2 gap-2 sm:max-w-md">
              <SelectField label="Recurso" value={x.perTurn.resource} options={recursos} onChange={(e) => setLista(lista.map((y, j) => (j === i && y.perTurn ? { ...y, perTurn: { ...y.perTurn, resource: e.target.value } } : y)))} />
              <TextField
                label="Por turno"
                hint="Negativo resta, positivo suma"
                type="number"
                value={String(x.perTurn.amount)}
                onChange={(e) => setLista(lista.map((y, j) => (j === i && y.perTurn ? { ...y, perTurn: { ...y.perTurn, amount: Math.trunc(Number(e.target.value) || 0) } } : y)))}
              />
            </div>
          ) : null}
        </fieldset>
      ))}
      <div>
        <Button onClick={() => setLista([...lista, { key: claveUnica('estado', lista.map((y) => y.key)), name: 'Nuevo estado', description: '', color: c.palette[0]?.hex ?? '#b3aaa3' }])}>Agregar estado</Button>
      </div>
    </Bloque>
  )
}

export function PasoMonedas({ c, set }: { c: TemplateConfig; set: Set }) {
  const lista = c.currency
  const setLista = (currency: typeof lista) => set({ ...c, currency })
  const ejemplo = lista.reduce((t, m) => t + m.value * 3, 0) + 7
  return (
    <Bloque titulo="Moneda" ayuda="Cuántas unidades de la más pequeña vale cada una. Por ejemplo: Oro 100, Plata 10, Cobre 1. El cambio se da solo al pagar.">
      {lista.map((m, i) => (
        <div key={m.key} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_9rem_auto]">
          <TextField label={`Moneda ${i + 1}`} value={m.name} onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, name: e.target.value, abbr: y.abbr || abreviar(e.target.value).slice(0, 1).toLowerCase() } : y)))} />
          <TextField label="Abreviatura" value={m.abbr} maxLength={4} onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, abbr: e.target.value } : y)))} />
          <TextField
            label="Vale (en la menor)"
            type="number"
            min={1}
            value={String(m.value)}
            onChange={(e) => setLista(lista.map((y, j) => (j === i ? { ...y, value: Math.max(1, Math.trunc(Number(e.target.value) || 1)) } : y)))}
          />
          <Quitar que={m.name} disabled={lista.length <= 1} onClick={() => setLista(lista.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div>
        <Button
          disabled={lista.length >= 8}
          onClick={() => setLista([...lista, { key: claveUnica('moneda', lista.map((y) => y.key)), name: 'Moneda', abbr: 'm', value: Math.max(...lista.map((y) => y.value)) * 10 }])}
        >
          Agregar moneda
        </Button>
      </div>
      <p className="m-0 text-sm text-text-muted">Ejemplo: un saldo de {ejemplo.toLocaleString('es-CO')} se ve como «{formatoMoneda(c, ejemplo)}».</p>
    </Bloque>
  )
}
