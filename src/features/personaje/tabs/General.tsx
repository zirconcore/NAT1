import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import { formatoBono, formatoNumero } from '@/domain/rules/format'
import type { LineaEstadistica, RecursoCalculado, ValorAC } from '@/domain/rules/sheet'
import type { TemplateConfig } from '@/domain/rules/config'
import { StoredImage } from '@/ui/StoredImage'
import { formatoAC } from '@/domain/rules/format'
import { EfectosActivos } from '@/features/efectos/Efectos'
import { EditarAC, TablaArmorClass } from '../ArmorClass'
import { Button } from '@/ui/Button'
import { FormError, TextField } from '@/ui/form'
import { ResourceBar } from '@/ui/ResourceBar'
import { SectionPanel } from '@/ui/SectionPanel'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import type { TabProps } from '../Hoja'

/** Recurso con controles de gasto (adjust_resource es atómico en la base). */
function Recurso({ r, characterId, refrescar }: { r: RecursoCalculado; characterId: string; refrescar: () => Promise<void> }) {
  const db = useDb()
  const { anunciar } = useToast()
  const [cantidad, setCantidad] = useState('1')
  const { run, busy, error } = useAccion()
  const aplicar = async (signo: 1 | -1) => {
    const n = Math.max(0, Math.trunc(Number(cantidad))) * signo
    if (!n) return
    const res = await run(() => db.rpc<number>('adjust_resource', { p_character: characterId, p_key: r.key, p_delta: n }))
    if (res.ok) {
      await refrescar()
      anunciar(`${r.name}: ${r.max - res.value} de ${r.max}`)
    }
  }
  return (
    <div data-recurso={r.key}>
      <ResourceBar recurso={r} />
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <TextField className="w-24" label={`Cantidad (${r.name})`} type="number" inputMode="numeric" min={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
        <Button disabled={busy} onClick={() => void aplicar(1)} aria-label={`Sumar ${cantidad} a ${r.spentLabel.toLowerCase()} de ${r.name}`}>
          {r.spentLabel} +
        </Button>
        <Button disabled={busy} onClick={() => void aplicar(-1)} aria-label={`Recuperar ${cantidad} de ${r.name}`}>
          Recuperar
        </Button>
      </div>
      {error ? <p role="alert" className="m-0 mt-1 text-sm text-[#f49a96]">{error}</p> : null}
      <p className="m-0 mt-1 text-[13px] text-text-muted">
        {r.spentLabel}: {r.gastado}
      </p>
    </div>
  )
}

/** Solo el máster: ajustar el máximo de cada recurso del personaje. */
function Maximos({ f, config, refrescar }: TabProps) {
  const db = useDb()
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(config.resources.map((r) => [r.key, String(f.pj.resource_overrides[r.key] ?? '')])))
  const { run, busy, error } = useAccion()
  return (
    <SectionPanel title="Máximos de recursos (máster)" icon="engranaje" color={sectionColors.armorClass}>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const overrides: Record<string, number> = {}
          for (const [k, x] of Object.entries(v)) if (x !== '') overrides[k] = Math.trunc(Number(x))
          const r = await run(() => db.update('characters', { id: f.pj.id }, { resource_overrides: overrides }))
          if (r.ok) await refrescar()
        }}
      >
        <FormError message={error} />
        {config.resources.map((r) => (
          <TextField key={r.key} className="w-32" label={`${r.name} (base ${r.base})`} type="number" inputMode="numeric" value={v[r.key] ?? ''} placeholder={String(r.base)} onChange={(e) => setV({ ...v, [r.key]: e.target.value })} />
        ))}
        <Button type="submit" disabled={busy}>
          Guardar máximos
        </Button>
      </form>
    </SectionPanel>
  )
}

const b = (n: number) => (n === 0 ? '0' : formatoBono(n))

/** Abreviatura de una estadística principal o secundaria. */
function abbrDe(config: TemplateConfig, key: string): string {
  const p = config.primaryStats.find((x) => x.key === key)
  if (p) return p.abbr
  if (config.secondaryStats.enabled) for (const par of Object.values(config.secondaryStats.map)) for (const s of par) if (s.key === key) return s.abbr
  return key.slice(0, 3).toUpperCase()
}

/**
 * Tabla de estadísticas como en el Excel (objetivo 30): Puntos base, Bonificador, por
 * competencia, por equipo, por buff y Suma al dado. En pantallas angostas usa abreviaturas.
 */
function TablaStats({ titulo, filas, config }: { titulo: string; filas: readonly LineaEstadistica[]; config: TemplateConfig }) {
  const th = 'px-1 py-1.5 text-right font-semibold'
  return (
    <section aria-label={titulo} className="rounded-card border border-line bg-surface-1 p-3">
      <h3 className="m-0 mb-2 font-display text-base font-semibold text-brasa-ink">{titulo}</h3>
      <table className="w-full table-fixed border-collapse text-sm tabular" data-tabla-stats={titulo}>
        <thead>
          <tr className="text-text-muted">
            <th scope="col" className="w-[26%] py-1.5 text-left font-semibold">
              <span className="sr-only">Estadística</span>
            </th>
            <th scope="col" className={th}>
              <abbr title="Puntos base">Base</abbr>
            </th>
            <th scope="col" className={th}>
              <abbr title="Bonificador">Bon.</abbr>
            </th>
            <th scope="col" className={th}>
              <abbr title="Bonificador por competencia">Comp.</abbr>
            </th>
            <th scope="col" className={th}>
              <abbr title="Bonificador por equipo">Eq.</abbr>
            </th>
            <th scope="col" className={th}>
              <abbr title="Bonificador por buff">Buff</abbr>
            </th>
            <th scope="col" className={`${th} text-text`}>
              <abbr title="Suma al dado">Suma</abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((l) => (
            <tr key={l.key} className="border-t border-line" data-stat={l.key}>
              <th scope="row" className="truncate py-1.5 pr-1 text-left font-semibold">
                <span className="sm:hidden" aria-hidden="true">
                  {abbrDe(config, l.key)}
                </span>
                <span className="max-sm:sr-only">{l.name}</span>
              </th>
              <td className="px-1 text-right">{l.base}</td>
              <td className="px-1 text-right">{b(l.bonificador)}</td>
              <td className="px-1 text-right">{b(l.competencia)}</td>
              <td className="px-1 text-right">{b(l.equipo)}</td>
              <td className="px-1 text-right">{b(l.buff)}</td>
              <td className="px-1 text-right font-display text-base font-bold text-brasa-ink">{formatoBono(l.sumaAlDado)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** Tiradas (como Ataque): estadística, ítem, habilidad, buff y total. */
function Tirada({ a, esMaster, characterId }: { a: ValorAC; esMaster: boolean; characterId: string }) {
  const [editar, setEditar] = useState(false)
  return (
    <section aria-label={a.name} className="rounded-card border border-line bg-surface-1 p-3" data-ac={a.key}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="m-0 font-display text-base font-semibold">{a.name}</h3>
        <strong className="font-display text-2xl tabular">{formatoAC(a)}</strong>
      </div>
      <dl className="m-0 mt-1 grid grid-cols-5 gap-1 text-center text-xs text-text-muted">
        {[
          ['Est.', a.estadistica + a.competencia],
          ['Ítem', a.items],
          ['Hab.', a.habilidad],
          ['Buff', a.buff],
          ['Ajuste', a.ajuste],
        ].map(([t, v]) => (
          <div key={t as string}>
            <dt>{t}</dt>
            <dd className="m-0 font-bold text-text tabular">{b(v as number)}</dd>
          </div>
        ))}
      </dl>
      {a.motivo ? <p className="m-0 mt-1 text-xs text-text-muted">Ajuste: {a.motivo}</p> : null}
      {esMaster ? (
        <button type="button" className="mt-1 min-h-11 rounded-control px-2 text-sm font-semibold text-brasa-ink hover:bg-surface-2" onClick={() => setEditar(true)}>
          Editar<span className="sr-only"> {a.name}</span>
        </button>
      ) : null}
      {editar ? <EditarAC a={a} destino={{ character_id: characterId, npc_id: null }} cerrar={() => setEditar(false)} /> : null}
    </section>
  )
}

export function TabGeneral(p: TabProps) {
  const { f, hoja, config, esMaster, refrescar } = p
  const secundarias1 = hoja.principales.flatMap((l) => (l.secundarias[0] ? [l.secundarias[0]] : []))
  const secundarias2 = hoja.principales.flatMap((l) => (l.secundarias[1] ? [l.secundarias[1]] : []))
  const defensas = hoja.ac.filter((a) => !a.esTirada)
  const tiradas = hoja.ac.filter((a) => a.esTirada)
  // Vida (el primero) y, si hay 3 o más, el último (Cordura) van a la derecha; el resto, bajo el retrato.
  const propios = new Set([hoja.recursos[0]?.key, hoja.recursos.length >= 3 ? hoja.recursos.at(-1)?.key : undefined].filter(Boolean))
  const centro = hoja.recursos.filter((r) => !propios.has(r.key))
  const derecha = hoja.recursos.filter((r) => propios.has(r.key))
  const progreso = hoja.progreso
  return (
    <div className="flex flex-col gap-5">
      <EfectosActivos config={config} esMaster={esMaster} destino={{ character_id: f.pj.id, npc_id: null, nombre: f.pj.name }} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.8fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <div className="flex flex-col gap-3">
          <TablaStats titulo="Estadísticas principales" filas={hoja.principales} config={config} />
          {secundarias1.length > 0 ? <TablaStats titulo="Secundarias 1" filas={secundarias1} config={config} /> : null}
          {secundarias2.length > 0 ? <TablaStats titulo="Secundarias 2" filas={secundarias2} config={config} /> : null}
        </div>
        <div className="flex flex-col items-center gap-3">
          <StoredImage bucket="portraits" path={f.pj.portrait_path} alt={`Retrato de ${f.pj.name}`} fallback={f.pj.name} shape="square" className="aspect-[3/4] w-full max-w-64 text-4xl" />
          <div className="text-center">
            <p className="m-0 font-display text-xl font-semibold">{f.pj.name}</p>
            {f.pj.title ? <p className="m-0 font-display italic text-brasa-ink">{f.pj.title}</p> : null}
            {f.raza ? <p className="m-0 text-sm text-text-muted">{f.raza.name}</p> : null}
          </div>
          <section aria-label="Recursos" className="flex w-full flex-col gap-3">
            {centro.map((r) => (
              <Recurso key={r.key} r={r} characterId={f.pj.id} refrescar={refrescar} />
            ))}
          </section>
        </div>
        <div className="flex flex-col gap-3">
          <section aria-label="Identidad" className="rounded-card border border-line bg-surface-1 p-3">
            <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <dt className="text-text-muted">Nombre</dt>
              <dd className="m-0 font-semibold">{f.pj.name}</dd>
              {f.pj.nickname ? (
                <>
                  <dt className="text-text-muted">Apodo</dt>
                  <dd className="m-0">{f.pj.nickname}</dd>
                </>
              ) : null}
              <dt className="text-text-muted">Nivel</dt>
              <dd className="m-0 font-display text-lg font-bold">{progreso.nivel}</dd>
              {f.pj.age !== null ? (
                <>
                  <dt className="text-text-muted">Edad</dt>
                  <dd className="m-0">{f.pj.age}</dd>
                </>
              ) : null}
              {f.pj.height !== null ? (
                <>
                  <dt className="text-text-muted">Altura</dt>
                  <dd className="m-0">{f.pj.height}</dd>
                </>
              ) : null}
              <dt className="text-text-muted">Competencia</dt>
              <dd className="m-0 font-bold">{formatoBono(hoja.competencia)}</dd>
              <dt className="text-text-muted">Experiencia</dt>
              <dd className="m-0 tabular">
                {formatoNumero(progreso.xp)}
                {progreso.hasta !== null ? ` / ${formatoNumero(progreso.hasta)}` : ''}
              </dd>
            </dl>
          </section>
          <SectionPanel title="Armor class" icon="escudo" color={sectionColors.armorClass}>
            <TablaArmorClass ac={defensas} esMaster={esMaster} destino={{ character_id: f.pj.id, npc_id: null }} />
          </SectionPanel>
          {tiradas.map((a) => (
            <Tirada key={a.key} a={a} esMaster={esMaster} characterId={f.pj.id} />
          ))}
          <section aria-label="Recursos principales" className="flex flex-col gap-3">
            {derecha.map((r) => (
              <Recurso key={r.key} r={r} characterId={f.pj.id} refrescar={refrescar} />
            ))}
          </section>
        </div>
      </div>
      {config.modules.weaknesses ? (
        <SectionPanel title="Debilidades" icon="debilidades" color={sectionColors.debilidades}>
          {f.debilidades.length === 0 ? <p className="m-0 text-sm text-text-muted">Sin debilidades.</p> : null}
          <ul className="m-0 pl-5 text-text-soft">
            {f.debilidades.map((d) => (
              <li key={d.id}>{d.text}</li>
            ))}
          </ul>
        </SectionPanel>
      ) : null}
      {esMaster ? <Maximos {...p} /> : null}
    </div>
  )
}
