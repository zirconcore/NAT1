import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useAccion, useBackend, useDb } from '@/app/backend-context'
import type { Plantilla } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { PRESETS, type PresetId } from '@/domain/presets'
import { hexDe, migrarConfig, parseTemplateConfig, type TemplateConfig } from '@/domain/rules/config'
import { formatoAC, formatoBono, formatoNumero } from '@/domain/rules/format'
import { impactoCambioReglas, type PersonajeImpacto } from '@/domain/rules/impacto'
import { calcularHoja } from '@/domain/rules/sheet'
import { useGrupoCompleto } from '@/features/glosarios/datos-mesa'
import type { DatosPersonaje } from '@/features/personaje/estado'
import { Button } from '@/ui/Button'
import { ConfirmDialog } from '@/ui/Dialog'
import { CheckboxField, FormError, SelectField, TextField } from '@/ui/form'
import { ICONOS_RANURA, Icon, iconoRanura } from '@/ui/Icon'
import { Card, PageHeader, TierBadge } from '@/ui/misc'
import { ResourceBar } from '@/ui/ResourceBar'
import { StatCard } from '@/ui/StatCard'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import { ColorDePaleta, PasoCategorias, PasoEstados, PasoMonedas, TablaModificadores } from './PasosExtra'
import { activarSecundarias, agregarPrincipal, claveUnica, clavesDeEstadisticas, mover, personajeDeEjemplo, quitarPrincipal, umbralesIncrementales } from './editar'

const PASOS = ['Base', 'Niveles y XP', 'Principales', 'Competencia', 'Secundarias', 'Armor class', 'Recursos', 'Tiers', 'Ranuras y módulos', 'Categorías', 'Estados alterados', 'Moneda', 'Resumen'] as const
const RESUMEN = PASOS.length
const COLOR = sectionColors.armorClass

type Borrador = { config: TemplateConfig; base: PresetId | string; paso: number }
type Set = (c: TemplateConfig) => void

const clave = (mesaId: string) => `grimorio.asistente.${mesaId}`
const leerBorrador = (mesaId: string): Borrador | null => {
  try {
    const raw = window.localStorage.getItem(clave(mesaId))
    if (!raw) return null
    const b = JSON.parse(raw) as Borrador
    // Un borrador de antes de las modificaciones se pasa a la versión 2 y abre en el resumen.
    if ((b.config as { version?: number }).version === 1) return { ...b, config: migrarConfig(b.config) as TemplateConfig, paso: RESUMEN }
    return b
  } catch {
    return null
  }
}
const guardarBorrador = (mesaId: string, b: Borrador | null) => {
  try {
    if (b) window.localStorage.setItem(clave(mesaId), JSON.stringify(b))
    else window.localStorage.removeItem(clave(mesaId))
  } catch {
    /* sin localStorage: el borrador vive en memoria */
  }
}

function Num({ label, value, onChange, min, max, className = '' }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; className?: string }) {
  return (
    <TextField
      className={className}
      label={label}
      type="number"
      inputMode="numeric"
      value={Number.isFinite(value) ? value : ''}
      min={min}
      max={max}
      onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
    />
  )
}

function Quitar({ onClick, que, disabled }: { onClick: () => void; que: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="min-h-11 self-end rounded-control px-3 text-sm font-semibold text-[#f49a96] hover:bg-surface-2 disabled:text-text-muted">
      Quitar<span className="sr-only"> {que}</span>
    </button>
  )
}

function Mover({ i, total, onMove, que }: { i: number; total: number; onMove: (d: -1 | 1) => void; que: string }) {
  const b = 'inline-flex size-11 items-center justify-center rounded-control border border-line disabled:opacity-40'
  return (
    <div className="flex gap-1 self-end">
      <button type="button" className={b} disabled={i === 0} onClick={() => onMove(-1)} aria-label={`Subir ${que}`}>
        ↑
      </button>
      <button type="button" className={b} disabled={i === total - 1} onClick={() => onMove(1)} aria-label={`Bajar ${que}`}>
        ↓
      </button>
    </div>
  )
}

function Bloque({ titulo, children, ayuda }: { titulo: string; children: ReactNode; ayuda?: ReactNode }) {
  return (
    <Card className="mb-4">
      <h2 className="m-0 font-display text-lg font-semibold">{titulo}</h2>
      {ayuda ? <p className="m-0 mt-1 text-sm text-text-muted">{ayuda}</p> : null}
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </Card>
  )
}

// ── Pasos ─────────────────────────────────────────────────────────────────────

function PasoBase({ base, elegir, plantillas }: { base: string; elegir: (id: string, cfg: TemplateConfig) => void; plantillas: Plantilla[] }) {
  const opciones = [
    ...(Object.entries(PRESETS) as [PresetId, (typeof PRESETS)[PresetId]][]).map(([id, p]) => ({ id, nombre: p.nombre, descripcion: p.descripcion, config: p.config })),
    ...plantillas.map((t) => ({ id: t.id, nombre: t.name, descripcion: 'Plantilla guardada por ti.', config: t.config })),
  ]
  return (
    <fieldset className="m-0 grid gap-3 border-0 p-0 sm:grid-cols-2">
      <legend className="mb-3 font-display text-lg font-semibold">¿De qué reglas partes?</legend>
      {opciones.map((o) => (
        <label key={o.id} className={`flex cursor-pointer gap-3 rounded-card border p-4 ${base === o.id ? 'border-acero bg-surface-2' : 'border-line bg-surface-1'}`}>
          <input type="radio" name="base" className="mt-1 size-5 accent-[#b6c8da]" checked={base === o.id} onChange={() => elegir(o.id, o.config)} />
          <span>
            <span className="block font-display text-lg font-semibold">{o.nombre}</span>
            <span className="block text-sm text-text-muted">{o.descripcion}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

function PasoNiveles({ c, set }: { c: TemplateConfig; set: Set }) {
  const xp = c.xp
  return (
    <>
      <Bloque titulo="Niveles">
        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
          <Num label="Nivel mínimo" value={c.levels.min} min={1} onChange={(v) => set({ ...c, levels: { ...c.levels, min: v } })} />
          <Num label="Nivel máximo" value={c.levels.max} min={1} max={100} onChange={(v) => set({ ...c, levels: { ...c.levels, max: v } })} />
        </div>
      </Bloque>
      <Bloque titulo="Experiencia" ayuda="Incremental usa la XP total acumulada para llegar a cada nivel, como en el Excel.">
        <SelectField
          className="sm:max-w-sm"
          label="Modo de XP"
          value={xp.mode}
          onChange={(e) =>
            set({ ...c, xp: e.target.value === 'linear' ? { mode: 'linear', perLevel: 1000 } : { mode: 'incremental', thresholds: umbralesIncrementales(c) } })
          }
          options={[
            { value: 'linear', label: 'Lineal (misma XP por nivel)' },
            { value: 'incremental', label: 'Incremental (tabla de umbrales)' },
          ]}
        />
        {xp.mode === 'linear' ? (
          <Num className="sm:max-w-sm" label="XP por nivel" value={xp.perLevel} min={1} onChange={(v) => set({ ...c, xp: { mode: 'linear', perLevel: v } })} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: Math.max(0, c.levels.max - c.levels.min) }, (_, i) => c.levels.min + 1 + i).map((n) => {
              const v = xp.thresholds[String(n)] ?? 0
              const prev = n - 1 === c.levels.min ? 0 : (xp.thresholds[String(n - 1)] ?? 0)
              return (
                <div key={n} className="flex items-end gap-2">
                  <Num className="flex-1" label={`XP total para nivel ${n}`} value={v} min={0} onChange={(val) => set({ ...c, xp: { mode: 'incremental', thresholds: { ...xp.thresholds, [String(n)]: val } } })} />
                  <span className="mb-3 w-20 text-right text-sm text-text-muted tabular">+{formatoNumero(v - prev)}</span>
                </div>
              )
            })}
          </div>
        )}
      </Bloque>
    </>
  )
}

function PasoPrincipales({ c, set }: { c: TemplateConfig; set: Set }) {
  const mod = c.modifier
  return (
    <>
      <Bloque titulo="Estadísticas principales" ayuda="Cada una recibe un color propio en la hoja.">
        {c.primaryStats.map((p, i) => (
          <div key={p.key} className="grid grid-cols-[1fr_6rem_auto] gap-2">
            <TextField label={`Nombre de la estadística ${i + 1}`} value={p.name} onChange={(e) => set({ ...c, primaryStats: c.primaryStats.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <TextField label="Abreviatura" value={p.abbr} maxLength={4} onChange={(e) => set({ ...c, primaryStats: c.primaryStats.map((x, j) => (j === i ? { ...x, abbr: e.target.value.toUpperCase() } : x)) })} />
            <Quitar que={p.name} disabled={c.primaryStats.length <= 1} onClick={() => set(quitarPrincipal(c, p.key))} />
          </div>
        ))}
        <div>
          <Button disabled={c.primaryStats.length >= 12} onClick={() => set(agregarPrincipal(c, `Estadística ${c.primaryStats.length + 1}`))}>
            Agregar estadística
          </Button>
        </div>
      </Bloque>
      <Bloque titulo="Reparto al crear personaje">
        <div className="grid grid-cols-3 gap-3 sm:max-w-lg">
          <Num label="Puntos totales" value={c.pointsTotal} min={1} onChange={(v) => set({ ...c, pointsTotal: v })} />
          <Num label="Mínimo por estadística" value={c.creationRange.min} min={1} onChange={(v) => set({ ...c, creationRange: { ...c.creationRange, min: v } })} />
          <Num label="Máximo por estadística" value={c.creationRange.max} max={99} onChange={(v) => set({ ...c, creationRange: { ...c.creationRange, max: v } })} />
        </div>
      </Bloque>
      <Bloque titulo="Tabla de bonificador" ayuda="Una sola tabla para todas las estadísticas.">
        <SelectField
          className="sm:max-w-sm"
          label="Bonificador"
          value={mod.preset}
          onChange={(e) => set({ ...c, modifier: e.target.value === 'dnd' ? { preset: 'dnd' } : { preset: 'custom', ranges: [{ from: 1, to: 9, mod: -1 }, { from: 10, to: 11, mod: 0 }, { from: 12, to: 99, mod: 1 }] } })}
          options={[
            { value: 'dnd', label: 'D&D: (puntos − 10) ÷ 2' },
            { value: 'custom', label: 'Rangos personalizados' },
          ]}
        />
        {mod.preset === 'custom' ? (
          <>
            {mod.ranges.map((r, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                <Num label={`Desde (rango ${i + 1})`} value={r.from} onChange={(v) => set({ ...c, modifier: { preset: 'custom', ranges: mod.ranges.map((x, j) => (j === i ? { ...x, from: v } : x)) } })} />
                <Num label="Hasta" value={r.to} onChange={(v) => set({ ...c, modifier: { preset: 'custom', ranges: mod.ranges.map((x, j) => (j === i ? { ...x, to: v } : x)) } })} />
                <Num label="Bonificador" value={r.mod} onChange={(v) => set({ ...c, modifier: { preset: 'custom', ranges: mod.ranges.map((x, j) => (j === i ? { ...x, mod: v } : x)) } })} />
                <Quitar que={`rango ${i + 1}`} disabled={mod.ranges.length <= 1} onClick={() => set({ ...c, modifier: { preset: 'custom', ranges: mod.ranges.filter((_, j) => j !== i) } })} />
              </div>
            ))}
            <div>
              <Button onClick={() => set({ ...c, modifier: { preset: 'custom', ranges: [...mod.ranges, { from: (mod.ranges.at(-1)?.to ?? 0) + 1, to: (mod.ranges.at(-1)?.to ?? 0) + 2, mod: 0 }] } })}>
                Agregar rango
              </Button>
            </div>
          </>
        ) : null}
        <TablaModificadores c={c} />
      </Bloque>
    </>
  )
}

function PasoCompetencia({ c, set }: { c: TemplateConfig; set: Set }) {
  const p = c.proficiency
  const tramos = p.byLevel
  const setTramos = (byLevel: typeof tramos) => set({ ...c, proficiency: p.mode === 'auto_threshold' ? { ...p, byLevel } : { mode: 'by_choice', byLevel } })
  return (
    <Bloque titulo="Competencia" ayuda="Automática: se suma a las estadísticas con base igual o mayor al umbral. Por elección: solo en las habilidades secundarias marcadas.">
      <SelectField
        className="sm:max-w-sm"
        label="Cómo se aplica"
        value={p.mode}
        onChange={(e) => set({ ...c, proficiency: e.target.value === 'auto_threshold' ? { mode: 'auto_threshold', threshold: 14, byLevel: tramos } : { mode: 'by_choice', byLevel: tramos } })}
        options={[
          { value: 'auto_threshold', label: 'Automática por umbral' },
          { value: 'by_choice', label: 'Por elección' },
        ]}
      />
      {p.mode === 'auto_threshold' ? <Num className="sm:max-w-sm" label="Umbral de base" value={p.threshold} onChange={(v) => set({ ...c, proficiency: { ...p, threshold: v } })} /> : null}
      {tramos.map((t, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
          <Num label={`Desde nivel (tramo ${i + 1})`} value={t.from} onChange={(v) => setTramos(tramos.map((x, j) => (j === i ? { ...x, from: v } : x)))} />
          <Num label="Hasta nivel" value={t.to} onChange={(v) => setTramos(tramos.map((x, j) => (j === i ? { ...x, to: v } : x)))} />
          <Num label="Bono" value={t.bonus} onChange={(v) => setTramos(tramos.map((x, j) => (j === i ? { ...x, bonus: v } : x)))} />
          <Quitar que={`tramo ${i + 1}`} disabled={tramos.length <= 1} onClick={() => setTramos(tramos.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div>
        <Button onClick={() => setTramos([...tramos, { from: (tramos.at(-1)?.to ?? 0) + 1, to: c.levels.max, bonus: (tramos.at(-1)?.bonus ?? 1) + 1 }])}>Agregar tramo</Button>
      </div>
    </Bloque>
  )
}

function PasoSecundarias({ c, set }: { c: TemplateConfig; set: Set }) {
  const s = c.secondaryStats
  return (
    <Bloque titulo="Estadísticas secundarias" ayuda="Cada principal tiene 2 secundarias que deben sumar el doble de la principal al crear el personaje.">
      <CheckboxField label="Usar secundarias de puntos" checked={s.enabled} onChange={(e) => set(activarSecundarias(c, e.target.checked))} />
      {s.enabled
        ? c.primaryStats.map((p) => {
            const par = s.map[p.key]
            if (!par) return null
            return (
              <div key={p.key} className="grid gap-2 sm:grid-cols-[8rem_1fr_5rem_1fr_5rem] sm:items-end">
                <p className="m-0 mb-3 font-semibold">{p.name}</p>
                {par.map((sec, i) => {
                  const cambiar = (campo: 'name' | 'abbr', valor: string) => {
                    const nuevo = par.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)) as typeof par
                    set({ ...c, secondaryStats: { enabled: true, map: { ...s.map, [p.key]: nuevo } } })
                  }
                  return (
                    <Fragment key={sec.key}>
                      <TextField label={`Secundaria ${i + 1} de ${p.name}`} value={sec.name} onChange={(e) => cambiar('name', e.target.value)} />
                      <TextField label={`Abreviatura de ${sec.name || `secundaria ${i + 1}`}`} value={sec.abbr} maxLength={4} onChange={(e) => cambiar('abbr', e.target.value.toUpperCase())} />
                    </Fragment>
                  )
                })}
              </div>
            )
          })
        : null}
    </Bloque>
  )
}

function PasoAC({ c, set }: { c: TemplateConfig; set: Set }) {
  const lista = c.armorClass
  const setLista = (armorClass: typeof lista) => set({ ...c, armorClass })
  return (
    <Bloque titulo="Armor class" ayuda="Base numérica (p. ej. 10) o tirada de d20. Se suma la «suma al dado» de las estadísticas marcadas.">
      {lista.map((a, i) => (
        <fieldset key={a.key} className="m-0 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold">{a.name || `Entrada ${i + 1}`}</legend>
          <div className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
            <TextField label="Nombre" value={a.name} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            {a.base === 'd20' ? (
              <p className="m-0 self-end pb-3 font-display text-lg">d20</p>
            ) : (
              <Num label="Base" value={a.base} onChange={(v) => setLista(lista.map((x, j) => (j === i ? { ...x, base: v } : x)))} />
            )}
            <Quitar que={a.name} onClick={() => setLista(lista.filter((_, j) => j !== i))} />
          </div>
          <CheckboxField label="Es una tirada (d20 + suma)" checked={a.base === 'd20'} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, base: e.target.checked ? 'd20' : 10 } : x)))} />
          <div className="flex flex-wrap gap-x-4">
            {c.primaryStats.map((p) => (
              <CheckboxField
                key={p.key}
                label={p.name}
                checked={a.stats.includes(p.key)}
                onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, stats: e.target.checked ? [...x.stats, p.key] : x.stats.filter((k) => k !== p.key) } : x)))}
              />
            ))}
          </div>
          <CheckboxField label="Suma la competencia" checked={a.addProficiency} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, addProficiency: e.target.checked } : x)))} />
        </fieldset>
      ))}
      <div>
        <Button onClick={() => setLista([...lista, { key: claveUnica('defensa', lista.map((x) => x.key)), name: 'Defensa', base: 10, stats: [], addProficiency: false }])}>Agregar entrada</Button>
      </div>
    </Bloque>
  )
}

function PasoRecursos({ c, set }: { c: TemplateConfig; set: Set }) {
  const lista = c.resources
  const setLista = (resources: typeof lista) => set({ ...c, resources })
  return (
    <Bloque titulo="Recursos" ayuda="Vida, maná, cordura u otros. El máster puede ajustar el máximo de cada personaje.">
      {lista.map((r, i) => (
        <div key={r.key} className="grid gap-2 rounded-control border border-line p-3 sm:grid-cols-[1fr_6rem_1fr_auto]">
          <TextField label={`Recurso ${i + 1}`} value={r.name} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <Num label="Base" value={r.base} min={0} onChange={(v) => setLista(lista.map((x, j) => (j === i ? { ...x, base: v } : x)))} />
          <TextField label="Nombre del gasto" value={r.spentLabel} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, spentLabel: e.target.value } : x)))} />
          <Quitar que={r.name} disabled={lista.length <= 1} onClick={() => setLista(lista.filter((_, j) => j !== i))} />
          <div className="sm:col-span-4">
            <ColorDePaleta c={c} set={set} label={`Color de ${r.name || `recurso ${i + 1}`}`} valor={r.color} alCambiar={(key, cfg) => ({ ...cfg, resources: cfg.resources.map((x, j) => (j === i ? { ...x, color: key } : x)) })} />
          </div>
        </div>
      ))}
      <div>
        <Button onClick={() => setLista([...lista, { key: claveUnica('recurso', lista.map((x) => x.key)), name: 'Recurso', base: 10, spentLabel: 'Usado', color: c.palette[0]?.key ?? 'rojo' }])}>Agregar recurso</Button>
      </div>
    </Bloque>
  )
}

function PasoTiers({ c, set }: { c: TemplateConfig; set: Set }) {
  const lista = c.tiers
  const setLista = (tiers: typeof lista) => set({ ...c, tiers })
  return (
    <Bloque titulo="Tiers de ítems" ayuda="Del más alto al más bajo. Usa las flechas para ordenarlos.">
      {lista.map((t, i) => (
        <div key={t.key} className="flex flex-col gap-2 rounded-control border border-line p-3">
          <div className="grid grid-cols-[auto_1fr_auto_auto] items-end gap-2">
            <span className="mb-2.5">
              <TierBadge name={t.name || '?'} color={/^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#b3aaa3'} />
            </span>
            <TextField label={`Tier ${i + 1}`} value={t.name} maxLength={20} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <Mover i={i} total={lista.length} que={t.name} onMove={(d) => setLista(mover(lista, i, d))} />
            <Quitar que={t.name} disabled={lista.length <= 1} onClick={() => setLista(lista.filter((_, j) => j !== i))} />
          </div>
          <ColorDePaleta
            c={c}
            set={set}
            label={`Color de ${t.name || `tier ${i + 1}`}`}
            valor={c.palette.find((p) => p.hex.toLowerCase() === t.color.toLowerCase())?.key ?? ''}
            alCambiar={(key, cfg) => ({ ...cfg, tiers: cfg.tiers.map((x, j) => (j === i ? { ...x, color: hexDe(cfg, key) } : x)) })}
          />
        </div>
      ))}
      <div>
        <Button onClick={() => setLista([...lista, { key: claveUnica('tier', lista.map((x) => x.key)), name: 'Nuevo', color: '#b3aaa3' }])}>Agregar tier</Button>
      </div>
    </Bloque>
  )
}

function PasoRanuras({ c, set }: { c: TemplateConfig; set: Set }) {
  const { mesa } = useMesa()
  const { storage } = useBackend()
  const slots = c.equipmentSlots
  const setSlots = (equipmentSlots: typeof slots) => set({ ...c, equipmentSlots })
  const m = c.modules
  const sk = c.secondarySkills
  return (
    <>
      <Bloque titulo="Ranuras de equipo">
        {slots.map((s, i) => (
          <div key={s.key} className="flex flex-col gap-2 rounded-control border border-line p-3">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-2">
            <span className="mb-1 inline-flex size-11 items-center justify-center overflow-hidden rounded-control border border-line">
              {s.logo ? <StoredImage bucket="mesa-assets" path={s.logo} alt="" fallback={s.name} shape="square" className="size-11" /> : <Icon name={iconoRanura(s.icon)} size={22} color="#e2b98c" />}
            </span>
            <TextField label={`Ranura ${i + 1}`} value={s.name} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            </div>
            <div className="flex flex-wrap items-end gap-2">
            <SelectField className="w-36" label="Ícono" value={s.icon} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, icon: e.target.value, logo: undefined } : x)))} options={ICONOS_RANURA.map((n) => ({ value: n, label: n }))} />
            <ImagePicker
              label={s.logo ? `Cambiar logo de ${s.name}` : `Subir logo de ${s.name}`}
              onPick={async (blob) => {
                const path = `${mesa.id}/slots/${s.key}-${crypto.randomUUID().slice(0, 8)}.webp`
                await storage.upload('mesa-assets', path, blob)
                setSlots(slots.map((x, j) => (j === i ? { ...x, logo: path } : x)))
              }}
            />
            <CheckboxField label="Aplica modificadores" checked={s.allowsModifiers} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, allowsModifiers: e.target.checked } : x)))} />
            <Mover i={i} total={slots.length} que={s.name} onMove={(d) => setSlots(mover(slots, i, d))} />
            <Quitar que={s.name} disabled={slots.length <= 1} onClick={() => setSlots(slots.filter((_, j) => j !== i))} />
          </div>
          </div>
        ))}
        <div>
          <Button onClick={() => setSlots([...slots, { key: claveUnica('ranura', slots.map((x) => x.key)), name: 'Ranura', icon: 'arma', allowsModifiers: true }])}>Agregar ranura</Button>
        </div>
      </Bloque>
      <Bloque titulo="Módulos">
        <CheckboxField label="Baúl (guardar objetos fuera del inventario)" checked={m.chest} onChange={(e) => set({ ...c, modules: { ...m, chest: e.target.checked } })} />
        <CheckboxField label="Misiones" checked={m.missions} onChange={(e) => set({ ...c, modules: { ...m, missions: e.target.checked } })} />
        <CheckboxField label="Debilidades" checked={m.weaknesses} onChange={(e) => set({ ...c, modules: { ...m, weaknesses: e.target.checked } })} />
        <CheckboxField
          label="Mejora de habilidades por veintes"
          checked={m.skillImprovement.enabled}
          onChange={(e) => set({ ...c, modules: { ...m, skillImprovement: e.target.checked ? { enabled: true, twentiesNeeded: 10 } : { enabled: false } } })}
        />
        {m.skillImprovement.enabled ? (
          <Num className="sm:max-w-xs" label="Veintes para mejorar" value={m.skillImprovement.twentiesNeeded} min={1} onChange={(v) => m.skillImprovement.enabled && set({ ...c, modules: { ...m, skillImprovement: { enabled: true, twentiesNeeded: v } } })} />
        ) : null}
        <SelectField className="sm:max-w-xs" label="Unidad de peso" value={c.weightUnit} onChange={(e) => set({ ...c, weightUnit: e.target.value as 'kg' | 'lb' })} options={[{ value: 'kg', label: 'Kilogramos' }, { value: 'lb', label: 'Libras' }]} />
      </Bloque>
      <Bloque titulo="Habilidades secundarias" ayuda="Libres: cada jugador escribe las suyas. Predefinidas: una lista fija ligada a una estadística (como las 18 de 5e).">
        <SelectField
          className="sm:max-w-sm"
          label="Tipo"
          value={sk.mode}
          onChange={(e) => set({ ...c, secondarySkills: e.target.value === 'free' ? { mode: 'free' } : { mode: 'predefined', list: [{ key: 'atletismo', name: 'Atletismo', stat: c.primaryStats[0]?.key ?? '' }] } })}
          options={[
            { value: 'free', label: 'Libres' },
            { value: 'predefined', label: 'Predefinidas' },
          ]}
        />
        {sk.mode === 'predefined'
          ? sk.list.map((h, i) => (
              <div key={h.key} className="grid grid-cols-[1fr_10rem_auto] gap-2">
                <TextField label={`Habilidad ${i + 1}`} value={h.name} onChange={(e) => set({ ...c, secondarySkills: { mode: 'predefined', list: sk.list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) } })} />
                <SelectField label="Estadística" value={h.stat} onChange={(e) => set({ ...c, secondarySkills: { mode: 'predefined', list: sk.list.map((x, j) => (j === i ? { ...x, stat: e.target.value } : x)) } })} options={c.primaryStats.map((p) => ({ value: p.key, label: p.name }))} />
                <Quitar que={h.name} disabled={sk.list.length <= 1} onClick={() => set({ ...c, secondarySkills: { mode: 'predefined', list: sk.list.filter((_, j) => j !== i) } })} />
              </div>
            ))
          : null}
        {sk.mode === 'predefined' ? (
          <div>
            <Button onClick={() => set({ ...c, secondarySkills: { mode: 'predefined', list: [...sk.list, { key: claveUnica('habilidad', [...sk.list.map((x) => x.key), ...clavesDeEstadisticas(c)]), name: 'Habilidad', stat: c.primaryStats[0]?.key ?? '' }] } })}>
              Agregar habilidad
            </Button>
          </div>
        ) : null}
      </Bloque>
    </>
  )
}

function Resumen({ c }: { c: TemplateConfig }) {
  const r = parseTemplateConfig(c)
  const hoja = useMemo(() => (r.ok ? calcularHoja(r.config, personajeDeEjemplo(r.config)) : null), [r])
  if (!r.ok)
    return (
      <div role="alert" className="rounded-card border border-[#f49a96]/60 bg-[#f49a96]/10 p-4">
        <p className="m-0 font-bold text-[#f49a96]">La configuración tiene {r.errors.length} error(es)</p>
        <ul className="m-0 mt-2 pl-5 text-text-soft">
          {r.errors.slice(0, 12).map((e, i) => (
            <li key={i}>{e.message}</li>
          ))}
        </ul>
      </div>
    )
  if (!hoja) return null
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-text-muted">
        Hoja de ejemplo calculada en vivo: nivel {hoja.progreso.nivel}, competencia {formatoBono(hoja.competencia)}, puntos repartidos parejo.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {hoja.principales.map((l) => (
          <StatCard key={l.key} linea={l} />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {hoja.recursos.map((rec) => (
          <ResourceBar key={rec.key} recurso={rec} />
        ))}
      </div>
      <Card>
        <h3 className="m-0 mb-2 font-display text-lg" style={{ color: COLOR }}>
          Armor class
        </h3>
        <ul className="m-0 flex list-none flex-wrap gap-4 p-0">
          {hoja.ac.map((a) => (
            <li key={a.key}>
              <span className="text-text-muted">{a.name}: </span>
              <strong className="font-display text-xl">{formatoAC(a)}</strong>
            </li>
          ))}
        </ul>
      </Card>
      <div className="flex flex-wrap gap-2">
        {c.tiers.map((t) => (
          <TierBadge key={t.key} name={t.name} color={t.color} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm text-text-muted">
        {c.equipmentSlots.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1 rounded-control border border-line px-2 py-1">
            {s.logo ? <StoredImage bucket="mesa-assets" path={s.logo} alt="" fallback={s.name} shape="square" className="size-4" /> : <Icon name={iconoRanura(s.icon)} size={16} color="#e2b98c" />}
            {s.name}
          </span>
        ))}
      </div>
      <p className="m-0 text-sm text-text-muted">
        {c.itemCategories.length} categorías de ítems · {c.conditions.length} estados alterados · Moneda: {[...c.currency].sort((a, b) => b.value - a.value).map((m) => m.name).join(', ')}
      </p>
    </div>
  )
}

export function Asistente() {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { toast } = useToast()
  const grupo = useGrupoCompleto()
  const [impacto, setImpacto] = useState<string[] | null>(null)
  const inicial = useMemo<Borrador>(
    () => leerBorrador(ctx.mesa.id) ?? (ctx.config ? { config: ctx.config, base: 'actual', paso: RESUMEN } : { config: PRESETS.reminiscencia.config, base: 'reminiscencia', paso: 1 }),
    [ctx.mesa.id, ctx.config],
  )
  const [b, setB] = useState<Borrador>(inicial)
  const [guardarComo, setGuardarComo] = useState(false)
  const [nombrePlantilla, setNombrePlantilla] = useState('')
  const { run, busy, error } = useAccion()
  const plantillas = useQuery({ queryKey: ['templates'], queryFn: () => db.select<Plantilla>('templates', { order: [['created_at', 'desc']] }) })
  useEffect(() => {
    guardarBorrador(ctx.mesa.id, b)
  }, [b, ctx.mesa.id])

  const set = (config: TemplateConfig) => setB((x) => ({ ...x, config }))
  const irA = (paso: number) => {
    setB((x) => ({ ...x, paso }))
    window.scrollTo({ top: 0 })
    document.getElementById('paso-titulo')?.focus()
  }
  const valido = parseTemplateConfig(b.config)
  const baseActual = b.base in PRESETS ? (b.base as PresetId) : 'custom'
  const guardar = async () => {
    const r = await run(() =>
      db.rpc('complete_setup', {
        p_mesa: ctx.mesa.id,
        p_config: b.config,
        p_template: b.base in PRESETS || b.base === 'actual' ? null : b.base,
        p_save_as: guardarComo ? nombrePlantilla : null,
        p_base: baseActual === 'personalizada' ? 'custom' : baseActual,
      }),
    )
    if (r.ok) {
      guardarBorrador(ctx.mesa.id, null)
      await qc.invalidateQueries()
      toast('Reglas guardadas.')
      navigate(`/mesa/${ctx.mesa.id}/panel`)
    }
  }

  return (
    <>
      <PageHeader
        title="Reglas de la mesa"
        color={COLOR}
        subtitle={
          ctx.config
            ? 'Puedes cambiarlas cuando quieras. Si el cambio afecta a personajes, antes de guardar verás a quién y cómo.'
            : 'Elige una plantilla y ajústala. El borrador se guarda en este navegador.'
        }
      />
      {
        <>
          <nav aria-label="Pasos del asistente" className="mb-5">
            <p className="m-0 mb-2 text-sm text-text-muted sm:hidden">
              Paso {b.paso} de {PASOS.length}
            </p>
            <ol className="m-0 flex list-none gap-1 overflow-x-auto p-0 pb-1">
              {PASOS.map((p, i) => (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => irA(i + 1)}
                    aria-current={b.paso === i + 1 ? 'step' : undefined}
                    className={`min-h-11 whitespace-nowrap rounded-control px-3 text-sm font-semibold ${b.paso === i + 1 ? 'bg-acero text-[#151315]' : 'border border-line text-text-muted hover:text-text'}`}
                  >
                    {i + 1}. {p}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <h2 id="paso-titulo" tabIndex={-1} className="m-0 mb-4 font-display text-xl font-semibold outline-none">
            {PASOS[b.paso - 1]}
          </h2>
          {b.paso === 1 ? (
            <>
              <PasoBase base={b.base} plantillas={plantillas.data ?? []} elegir={(id, config) => setB({ config, base: id, paso: 1 })} />
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="primary" color={COLOR} onClick={() => irA(RESUMEN)}>
                  Usar tal cual
                </Button>
                <Button onClick={() => irA(2)}>Personalizar</Button>
              </div>
            </>
          ) : null}
          {b.paso === 2 ? <PasoNiveles c={b.config} set={set} /> : null}
          {b.paso === 3 ? <PasoPrincipales c={b.config} set={set} /> : null}
          {b.paso === 4 ? <PasoCompetencia c={b.config} set={set} /> : null}
          {b.paso === 5 ? <PasoSecundarias c={b.config} set={set} /> : null}
          {b.paso === 6 ? <PasoAC c={b.config} set={set} /> : null}
          {b.paso === 7 ? <PasoRecursos c={b.config} set={set} /> : null}
          {b.paso === 8 ? <PasoTiers c={b.config} set={set} /> : null}
          {b.paso === 9 ? <PasoRanuras c={b.config} set={set} /> : null}
          {b.paso === 10 ? <PasoCategorias c={b.config} set={set} /> : null}
          {b.paso === 11 ? <PasoEstados c={b.config} set={set} /> : null}
          {b.paso === 12 ? <PasoMonedas c={b.config} set={set} /> : null}
          {b.paso === RESUMEN ? (
            <>
              <Resumen c={b.config} />
              <Card className="mt-4">
                <FormError message={error} />
                <CheckboxField label="Guardar también como plantilla" checked={guardarComo} onChange={(e) => setGuardarComo(e.target.checked)} />
                {guardarComo ? <TextField className="mt-2 sm:max-w-sm" label="Nombre de la plantilla" value={nombrePlantilla} onChange={(e) => setNombrePlantilla(e.target.value)} /> : null}
                <div className="mt-4">
                  <Button
                    variant="primary"
                    color={COLOR}
                    disabled={busy || !valido.ok || (guardarComo && !nombrePlantilla.trim())}
                    onClick={() => {
                      const avisos = ctx.config ? impactoCambioReglas(ctx.config, b.config, personajesParaImpacto(grupo.data ?? [])) : []
                      if (avisos.length > 0) setImpacto(avisos)
                      else void guardar()
                    }}
                  >
                    Guardar reglas
                  </Button>
                </div>
              </Card>
            </>
          ) : null}
          {b.paso > 1 && b.paso < RESUMEN ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button onClick={() => irA(b.paso - 1)}>Anterior</Button>
              <Button variant="primary" color={COLOR} onClick={() => irA(b.paso + 1)}>
                Siguiente
              </Button>
            </div>
          ) : null}
        </>
      }
      <ConfirmDialog
        open={impacto !== null}
        onClose={() => setImpacto(null)}
        title="Este cambio afecta a los personajes"
        confirmLabel="Guardar igual"
        busy={busy}
        body={
          <ul className="m-0 flex flex-col gap-1 pl-5" aria-label="Impacto del cambio">
            {(impacto ?? []).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        }
        onConfirm={() => {
          setImpacto(null)
          void guardar()
        }}
      />
    </>
  )
}

/** Lo que el resumen de impacto necesita de cada personaje del grupo. */
function personajesParaImpacto(grupo: readonly DatosPersonaje[]): PersonajeImpacto[] {
  return grupo.map((d) => ({
    nombre: d.pj.name,
    status: d.pj.status,
    xp: d.xp,
    base: d.pj.base_stats,
    equipados: d.holdings
      .filter((h) => h.location === 'equipado' && h.slot)
      .map((h) => ({ slot: h.slot ?? '', nombre: d.items.find((i) => i.id === h.item_id)?.name ?? h.custom_name ?? 'Objeto' })),
  }))
}
