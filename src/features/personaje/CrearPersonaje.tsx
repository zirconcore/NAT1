import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate } from 'react-router'
import { useAccion, useDb } from '@/app/backend-context'
import type { Personaje, Raza, Secundaria } from '@/data/api'
import { useMesa } from '@/features/mesa/contexto'
import { useFilas } from '@/features/glosarios/comun'
import type { TemplateConfig } from '@/domain/rules/config'
import { formatoAC } from '@/domain/rules/format'
import { validarPuntos } from '@/domain/rules/validation'
import { Button } from '@/ui/Button'
import { FormError, SelectField, TextField } from '@/ui/form'
import { Badge, Card, Loading, PageHeader, SoloLectura } from '@/ui/misc'
import { ResourceBar } from '@/ui/ResourceBar'
import { StatCard } from '@/ui/StatCard'
import { Stepper } from '@/ui/Stepper'
import { useToast } from '@/ui/Toast'
import { colorEstadistica, sectionColors } from '@/ui/tokens'
import { useFicha, type FichaCompleta } from './datos'
import { hojaDe } from './estado'

const COLOR = sectionColors.hoja
const PASOS = ['Identidad', 'Reparto', 'Secundarias', 'Revisión'] as const

/** Puntos iniciales: parejos dentro del rango; la raza, si trae puntos, los precarga (spec §2). */
export function puntosIniciales(c: TemplateConfig, raza?: Raza | null): Record<string, number> {
  const parejo = Math.min(c.creationRange.max, Math.max(c.creationRange.min, Math.floor(c.pointsTotal / c.primaryStats.length)))
  const base: Record<string, number> = {}
  for (const p of c.primaryStats) {
    const v = raza?.stats?.[p.key] ?? parejo
    base[p.key] = v
    if (c.secondaryStats.enabled) for (const s of c.secondaryStats.map[p.key] ?? []) base[s.key] = v
  }
  return base
}

function Identidad({ pj, crear, guardar }: { pj: Personaje | null; crear: (fila: Record<string, unknown>, raza: Raza | null) => Promise<boolean>; guardar: (patch: Record<string, unknown>) => Promise<boolean> }) {
  const razas = useFilas<Raza>('races', { order: [['name', 'asc']] })
  const [v, setV] = useState({
    name: pj?.name ?? '',
    nickname: pj?.nickname ?? '',
    title: pj?.title ?? '',
    age: pj?.age?.toString() ?? '',
    height: pj?.height?.toString() ?? '',
    race_id: pj?.race_id ?? '',
  })
  const fila = {
    name: v.name.trim(),
    nickname: v.nickname.trim() || null,
    title: v.title.trim() || null,
    age: v.age === '' ? null : Math.trunc(Number(v.age)),
    height: v.height === '' ? null : Number(v.height),
    race_id: v.race_id || null,
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const raza = razas.data?.find((r) => r.id === v.race_id) ?? null
        void (pj ? guardar(fila) : crear(fila, raza))
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Nombre del personaje" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={60} />
        <TextField label="Apodo" value={v.nickname} onChange={(e) => setV({ ...v, nickname: e.target.value })} />
        <TextField label="Título" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="el Errante" />
        <SelectField
          label="Raza"
          value={v.race_id}
          onChange={(e) => setV({ ...v, race_id: e.target.value })}
          options={[{ value: '', label: razas.data?.length ? 'Elige una raza' : 'Sin razas en esta mesa' }, ...(razas.data ?? []).map((r) => ({ value: r.id, label: r.name }))]}
          hint={pj ? undefined : 'Si la raza trae puntos sugeridos, se precargan en el reparto.'}
        />
        <TextField label="Edad" type="number" inputMode="numeric" value={v.age} onChange={(e) => setV({ ...v, age: e.target.value })} />
        <TextField label="Altura (m)" type="number" inputMode="decimal" step="0.01" value={v.height} onChange={(e) => setV({ ...v, height: e.target.value })} />
      </div>
      <div>
        <Button type="submit" variant="primary" color={COLOR} disabled={!v.name.trim()}>
          {pj ? 'Guardar y seguir' : 'Crear y seguir'}
        </Button>
      </div>
    </form>
  )
}

function Reparto({ config, inicial, guardar }: { config: TemplateConfig; inicial: Record<string, number>; guardar: (base: Record<string, number>) => Promise<boolean> }) {
  const [base, setBase] = useState(inicial)
  const suma = config.primaryStats.reduce((s, p) => s + (base[p.key] ?? 0), 0)
  const quedan = config.pointsTotal - suma
  const errores = validarPuntos(config, base)
  const { min, max } = config.creationRange
  const fijarPrincipal = (key: string, v: number) => {
    const sig = { ...base, [key]: v }
    if (config.secondaryStats.enabled) {
      const par = config.secondaryStats.map[key]
      const anterior = base[key] ?? 0
      if (par && par.every((s) => base[s.key] === anterior)) for (const s of par) sig[s.key] = v
    }
    setBase(sig)
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="sticky top-14 z-20 m-0 rounded-control border border-line bg-surface-2 px-4 py-3 font-display text-xl sm:top-2" aria-live="polite" data-quedan={quedan}>
        {quedan === 0 ? 'Repartiste todos los puntos' : quedan > 0 ? `Te quedan ${quedan} puntos` : `Te pasaste por ${-quedan} puntos`}
        <span className="ml-2 text-sm text-text-muted">
          ({suma} de {config.pointsTotal}; cada una entre {min} y {max})
        </span>
      </p>
      <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
        {config.primaryStats.map((p, i) => {
          const { ink } = colorEstadistica(i)
          const par = config.secondaryStats.enabled ? config.secondaryStats.map[p.key] : undefined
          const v = base[p.key] ?? 0
          const llevan = par ? par.reduce((s, x) => s + (base[x.key] ?? 0), 0) : 0
          return (
            <li key={p.key} className="rounded-card border border-line bg-surface-1 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-display text-lg font-semibold" style={{ color: ink }}>
                  {p.name}
                </span>
                <Stepper label={p.name} value={v} min={min} max={max} color={ink} onChange={(n) => fijarPrincipal(p.key, n)} />
              </div>
              {par ? (
                <div className="mt-3 border-t border-line pt-3">
                  <p className={`m-0 mb-2 text-sm ${llevan === 2 * v ? 'text-text-muted' : 'text-ambar-ink'}`}>
                    Repartir 2× {p.abbr} = {2 * v} (llevan {llevan})
                  </p>
                  <div className="flex flex-col gap-2">
                    {par.map((s) => (
                      <div key={s.key} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-text-soft">{s.name}</span>
                        <Stepper label={s.name} value={base[s.key] ?? 0} min={1} max={2 * max} color={ink} onChange={(n) => setBase({ ...base, [s.key]: n })} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {errores.length > 0 ? (
        <ul className="m-0 pl-5 text-sm text-ambar-ink" aria-label="Pendientes del reparto">
          {errores.map((e) => (
            <li key={e.campo + e.mensaje}>{e.mensaje}</li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button variant="primary" color={COLOR} onClick={() => void guardar(base)}>
          Guardar y seguir
        </Button>
      </div>
    </div>
  )
}

function SecundariasYDebilidades({ f, config, refrescar, seguir }: { f: FichaCompleta; config: TemplateConfig; refrescar: () => Promise<void>; seguir: () => void }) {
  const db = useDb()
  const [nombre, setNombre] = useState('')
  const [stat, setStat] = useState('')
  const [debilidad, setDebilidad] = useState('')
  const { run, busy, error } = useAccion()
  const hacer = async (fn: () => Promise<unknown>) => {
    const r = await run(fn)
    if (r.ok) await refrescar()
    return r.ok
  }
  const predefinidas = config.secondarySkills.mode === 'predefined'
  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      <Card>
        <h3 className="m-0 mb-3 font-display text-lg font-semibold">Habilidades secundarias</h3>
        {predefinidas ? <p className="m-0 mb-2 text-sm text-text-muted">Marca en las que tu personaje es competente.</p> : null}
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {f.secundarias.map((s: Secundaria) => (
            <li key={s.id} className="flex min-h-11 items-center gap-3">
              {predefinidas ? (
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 accent-[#f08a5d]"
                    checked={s.proficient}
                    onChange={(e) => void hacer(() => db.update('secondary_skills', { id: s.id }, { proficient: e.target.checked }))}
                  />
                  {s.name} <span className="text-sm text-text-muted">({config.primaryStats.find((p) => p.key === s.stat_key)?.abbr})</span>
                </label>
              ) : (
                <>
                  <span>
                    {s.name}
                    {s.stat_key ? <span className="text-sm text-text-muted"> ({config.primaryStats.find((p) => p.key === s.stat_key)?.abbr})</span> : null}
                  </span>
                  <button type="button" className="ml-auto min-h-11 px-2 text-sm font-semibold text-[#f49a96]" onClick={() => void hacer(() => db.remove('secondary_skills', { id: s.id }))}>
                    Quitar<span className="sr-only"> {s.name}</span>
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        {!predefinidas ? (
          <form
            className="mt-3 grid grid-cols-[1fr_9rem_auto] items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault()
              if (await hacer(() => db.insert('secondary_skills', { mesa_id: f.pj.mesa_id, character_id: f.pj.id, name: nombre.trim(), stat_key: stat || null }))) setNombre('')
            }}
          >
            <TextField label="Nueva habilidad secundaria" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <SelectField label="Estadística" value={stat} onChange={(e) => setStat(e.target.value)} options={[{ value: '', label: '—' }, ...config.primaryStats.map((p) => ({ value: p.key, label: p.name }))]} />
            <Button type="submit" disabled={busy || !nombre.trim()}>
              Agregar
            </Button>
          </form>
        ) : null}
      </Card>
      {config.modules.weaknesses ? (
        <Card>
          <h3 className="m-0 mb-3 font-display text-lg font-semibold" style={{ color: sectionColors.debilidades }}>
            Debilidades
          </h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {f.debilidades.map((d) => (
              <li key={d.id} className="flex min-h-11 items-center gap-3">
                <span>{d.text}</span>
                <button type="button" className="ml-auto min-h-11 px-2 text-sm font-semibold text-[#f49a96]" onClick={() => void hacer(() => db.remove('weaknesses', { id: d.id }))}>
                  Quitar<span className="sr-only"> {d.text}</span>
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-3 flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault()
              if (await hacer(() => db.insert('weaknesses', { mesa_id: f.pj.mesa_id, character_id: f.pj.id, text: debilidad.trim() }))) setDebilidad('')
            }}
          >
            <TextField className="min-w-56 flex-1" label="Nueva debilidad" value={debilidad} onChange={(e) => setDebilidad(e.target.value)} />
            <Button type="submit" disabled={busy || !debilidad.trim()}>
              Agregar
            </Button>
          </form>
        </Card>
      ) : null}
      <div>
        <Button variant="primary" color={COLOR} onClick={seguir}>
          Seguir a la revisión
        </Button>
      </div>
    </div>
  )
}

function Revision({ f, config }: { f: FichaCompleta; config: TemplateConfig }) {
  const hoja = hojaDe(config, { pj: f.pj, xp: f.xpTotal, holdings: f.holdings, items: f.items, secundarias: f.secundarias })
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {hoja.principales.map((l) => (
          <StatCard key={l.key} linea={l} />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {hoja.recursos.map((r) => (
          <ResourceBar key={r.key} recurso={r} />
        ))}
      </div>
      <Card>
        <ul className="m-0 flex list-none flex-wrap gap-4 p-0">
          {hoja.ac.map((a) => (
            <li key={a.key}>
              <span className="text-text-muted">{a.name}: </span>
              <strong className="font-display text-xl">{formatoAC(a)}</strong>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

export function CrearPersonaje() {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const pj = ctx.miPersonaje
  const ficha = useFicha(pj?.id)
  const [paso, setPaso] = useState(0)
  const { run, busy, error } = useAccion()
  const config = ctx.config
  if (!config) return <Loading />
  if (pj?.status === 'approved') return <Navigate to={`/mesa/${ctx.mesa.id}/hoja/general`} replace />
  const refrescar = async () => {
    await qc.invalidateQueries({ predicate: (q) => ['ficha', 'characters'].includes(String(q.queryKey[0])) })
  }
  const enRevision = pj?.status === 'pending_review'

  const crear = async (fila: Record<string, unknown>, raza: Raza | null) => {
    const r = await run(async () => {
      const [nuevo] = await db.insert<Personaje>('characters', { ...fila, mesa_id: ctx.mesa.id, user_id: ctx.userId, base_stats: puntosIniciales(config, raza) })
      if (nuevo && config.secondarySkills.mode === 'predefined') {
        await db.insert(
          'secondary_skills',
          config.secondarySkills.list.map((h) => ({ mesa_id: ctx.mesa.id, character_id: nuevo.id, key: h.key, name: h.name, stat_key: h.stat, proficient: false })),
        )
      }
    })
    if (r.ok) {
      await refrescar()
      setPaso(1)
    }
    return r.ok
  }
  const guardar = async (patch: Record<string, unknown>, siguiente: number) => {
    if (!pj) return false
    const r = await run(() => db.update('characters', { id: pj.id }, patch))
    if (r.ok) {
      await refrescar()
      setPaso(siguiente)
    }
    return r.ok
  }

  return (
    <SoloLectura activo={ctx.cerrada}>
      <PageHeader
        title={pj ? pj.name : 'Crea tu personaje'}
        color={COLOR}
        subtitle={
          enRevision ? (
            'Enviado: el máster lo está revisando.'
          ) : (
            <>
              Reparte <strong>{config.pointsTotal}</strong> puntos y envíalo al máster para que lo apruebe.
            </>
          )
        }
        actions={pj ? <Badge color={enRevision ? '#f0cb7e' : pj.status === 'changes_requested' ? '#f5a3c1' : '#b3aaa3'}>{enRevision ? 'En revisión' : pj.status === 'changes_requested' ? 'Cambios pedidos' : 'Borrador'}</Badge> : null}
      />
      {pj?.status === 'changes_requested' && pj.review_comment ? (
        <div role="status" className="mb-4 rounded-card border border-rosa-ink/60 bg-rosa/10 p-4">
          <p className="m-0 font-bold text-rosa-ink">El máster pidió cambios</p>
          <p className="m-0 mt-1 text-text-soft">{pj.review_comment}</p>
        </div>
      ) : null}
      <FormError message={error} />
      {enRevision && ficha.data ? (
        <>
          <Revision f={ficha.data} config={config} />
          <div className="mt-4">
            <Button
              disabled={busy}
              onClick={async () => {
                const r = await run(() => db.rpc('withdraw_character', { p_character: pj.id }))
                if (r.ok) await refrescar()
              }}
            >
              Retirar envío
            </Button>
          </div>
        </>
      ) : null}
      {!enRevision ? (
        <>
          <nav aria-label="Pasos de la creación" className="mb-5">
            <ol className="m-0 flex list-none gap-1 overflow-x-auto p-0">
              {PASOS.map((p, i) => (
                <li key={p}>
                  <button
                    type="button"
                    disabled={!pj && i > 0}
                    aria-current={paso === i ? 'step' : undefined}
                    onClick={() => setPaso(i)}
                    className={`min-h-11 whitespace-nowrap rounded-control px-3 text-sm font-semibold disabled:opacity-50 ${paso === i ? 'bg-brasa-ink text-[#151315]' : 'border border-line text-text-muted'}`}
                  >
                    {i + 1}. {p}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <h2 className="m-0 mb-4 font-display text-xl font-semibold">{PASOS[paso]}</h2>
          {paso === 0 ? <Identidad pj={pj} crear={crear} guardar={(patch) => guardar(patch, 1)} /> : null}
          {paso === 1 && pj ? <Reparto key={pj.updated_at} config={config} inicial={pj.base_stats} guardar={(base) => guardar({ base_stats: base }, 2)} /> : null}
          {paso === 2 && ficha.data ? <SecundariasYDebilidades f={ficha.data} config={config} refrescar={refrescar} seguir={() => setPaso(3)} /> : null}
          {paso === 3 && ficha.data ? (
            <>
              <Revision f={ficha.data} config={config} />
              {validarPuntos(config, ficha.data.pj.base_stats).length > 0 ? (
                <p className="m-0 mt-4 font-semibold text-ambar-ink">Antes de enviar, termina el reparto de puntos.</p>
              ) : null}
              <div className="mt-4">
                <Button
                  variant="primary"
                  color={COLOR}
                  disabled={busy || validarPuntos(config, ficha.data.pj.base_stats).length > 0}
                  onClick={async () => {
                    const r = await run(() => db.rpc('submit_character', { p_character: ficha.data?.pj.id }))
                    if (r.ok) {
                      await refrescar()
                      toast('Enviado al máster.')
                    }
                  }}
                >
                  Enviar a aprobación
                </Button>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </SoloLectura>
  )
}
