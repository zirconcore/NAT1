import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Navigate, NavLink, useParams } from 'react-router'
import { useAccion, useBackend, useDb } from '@/app/backend-context'
import { useMesa } from '@/features/mesa/contexto'
import { formatoNumero } from '@/domain/rules/format'
import { mensajeDeError } from '@/lib/errors'
import { Button } from '@/ui/Button'
import { Icon } from '@/ui/Icon'
import { SubidaDeNivel } from '@/ui/motion'
import { Badge, ErrorBox, Loading, SoloLectura } from '@/ui/misc'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { navegacion } from '@/features/mesa/MesaShell'
import { useFicha, type FichaCompleta } from './datos'
import { hojaDe } from './estado'
import { TabEquipo } from './tabs/Equipo'
import { TabGeneral } from './tabs/General'
import { TabHabilidades } from './tabs/Habilidades'
import { TabInventario } from './tabs/Inventario'
import { TabConocidos, TabInformacion, TabMisiones, TabSecundarias } from './tabs/Otras'
import type { HojaCalculada } from '@/domain/rules/sheet'
import type { TemplateConfig } from '@/domain/rules/config'

export type TabProps = { f: FichaCompleta; hoja: HojaCalculada; config: TemplateConfig; esMaster: boolean; refrescar: () => Promise<void> }

const TABS = ['general', 'habilidades', 'equipo', 'inventario', 'misiones', 'informacion', 'conocidos', 'secundarias'] as const
type Tab = (typeof TABS)[number]

/** El máster revisó al personaje tras un cambio de reglas (objetivo 8). */
function MarcarRevisado({ characterId }: { characterId: string }) {
  const db = useDb()
  const qc = useQueryClient()
  const accion = useAccion()
  return (
    <p className="m-0 mt-2 flex flex-wrap items-center gap-2 text-sm text-text-muted">
      Conserva sus puntos; revisa el reparto con el jugador y luego márcalo.
      <Button
        disabled={accion.busy}
        onClick={async () => {
          const r = await accion.run(() => db.rpc('mark_character_reviewed', { p_character: characterId }))
          if (r.ok) await qc.invalidateQueries({ queryKey: ['ficha'] })
        }}
      >
        Marcar revisado
      </Button>
      {accion.error ? <span role="alert" className="font-semibold text-[#f49a96]">{accion.error}</span> : null}
    </p>
  )
}

function Cabecera({ f, hoja, esMaster }: { f: FichaCompleta; hoja: HojaCalculada; esMaster: boolean }) {
  const { mesa } = useMesa()
  const { storage } = useBackend()
  const db = useDb()
  const qc = useQueryClient()
  const p = hoja.progreso
  return (
    <header className="mb-5 flex flex-wrap items-center gap-4">
      <div className="flex flex-col items-center gap-1">
        <StoredImage bucket="portraits" path={f.pj.portrait_path} alt={`Retrato de ${f.pj.name}`} fallback={f.pj.name} shape="hex" className="size-20 border-2 border-brasa text-2xl" />
        <ImagePicker
          forma="retrato"
          label="Cambiar retrato"
          onPick={async (blob) => {
            const path = `${mesa.id}/${f.pj.id}/retrato-${Date.now()}.webp`
            await storage.upload('portraits', path, blob)
            await db.update('characters', { id: f.pj.id }, { portrait_path: path })
            await qc.invalidateQueries({ queryKey: ['ficha'] })
          }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="m-0 font-display text-3xl font-semibold" data-nombre-personaje>
          {f.pj.name}
          {f.pj.nickname ? <span className="ml-2 text-lg text-text-muted wrap-anywhere">«{f.pj.nickname}»</span> : null}
        </h1>
        {f.pj.title ? <p className="m-0 font-display italic text-brasa-ink">{f.pj.title}</p> : null}
        <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-sm text-text-muted">
          {f.raza ? <span>{f.raza.name}</span> : null}
          {f.pj.age !== null ? <span>· {f.pj.age} años</span> : null}
          {f.pj.height !== null ? <span>· {Number(f.pj.height)} m</span> : null}
          {esMaster ? <Badge color="#f6a983">Vista del máster</Badge> : null}
          {f.pj.por_ajustar ? <Badge color="#f0cb7e">Por ajustar: las reglas cambiaron</Badge> : null}
        </p>
        {esMaster && f.pj.por_ajustar ? <MarcarRevisado characterId={f.pj.id} /> : null}
      </div>
      <div className="w-full sm:w-64">
        <p className="m-0 flex items-baseline justify-between">
          <span className="font-display text-2xl font-bold text-ambar-ink" data-nivel>
            Nivel {p.nivel}
          </span>
          <span className="text-sm text-text-muted tabular">{formatoNumero(p.xp)} XP</span>
        </p>
        <div className="mt-1 h-2 rounded-full bg-track" role="progressbar" aria-label="Progreso al siguiente nivel" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.fraccion * 100)}>
          <div className="h-2 rounded-full bg-ambar" style={{ width: `${p.fraccion * 100}%` }} />
        </div>
        <p className="m-0 mt-1 text-[13px] text-text-muted">{p.faltan === null ? 'Nivel máximo' : `Faltan ${formatoNumero(p.faltan)} XP para el nivel ${p.nivel + 1}`}</p>
      </div>
    </header>
  )
}

export function Hoja() {
  const ctx = useMesa()
  const { characterId, tab = 'general' } = useParams()
  const qc = useQueryClient()
  const esMaster = ctx.rol === 'master'
  const id = esMaster ? characterId : ctx.miPersonaje?.id
  const ficha = useFicha(id)
  const t = (TABS as readonly string[]).includes(tab) ? (tab as Tab) : 'general'
  useEffect(() => {
    if (ficha.data) document.title = `${ficha.data.pj.name} · ${ctx.mesa.name}`
  }, [ficha.data, ctx.mesa.name])
  if (!esMaster && ctx.miPersonaje?.status !== 'approved') return <Navigate to={`/mesa/${ctx.mesa.id}/crear-personaje`} replace />
  if (ficha.error) return <ErrorBox message={mensajeDeError(ficha.error)} onRetry={() => void ficha.refetch()} />
  if (ficha.isPending || !ctx.config) return <Loading />
  if (!ficha.data) return <ErrorBox message="No encontramos ese personaje." />
  const f = ficha.data
  const config = ctx.config
  const hoja = hojaDe(config, { pj: f.pj, xp: f.xpTotal, holdings: f.holdings, items: f.items, secundarias: f.secundarias, conjuntos: f.conjuntos, habilidades: f.habilidades, skills: f.skills })
  const props: TabProps = { f, hoja, config, esMaster, refrescar: () => qc.invalidateQueries({ queryKey: ['ficha'] }) }
  const base = esMaster ? `/mesa/${ctx.mesa.id}/personaje/${f.pj.id}` : `/mesa/${ctx.mesa.id}/hoja`
  const visibles = TABS.filter((x) => x !== 'misiones' || config.modules.missions)
  const nombres: Record<Tab, string> = {
    general: 'General', habilidades: 'Habilidades', equipo: 'Equipo', inventario: 'Inventario', misiones: 'Misiones',
    informacion: 'Información', conocidos: 'Conocidos', secundarias: 'Secundarias',
  }
  const iconos = Object.fromEntries(navegacion({ ...ctx, rol: 'player', miPersonaje: { ...f.pj, status: 'approved' } }).items.map((i) => [i.to.split('/').pop(), i]))
  return (
    <SoloLectura activo={ctx.cerrada}>
      <Cabecera f={f} hoja={hoja} esMaster={esMaster} />
      {!esMaster ? <SubidaDeNivel characterId={f.pj.id} nivel={hoja.progreso.nivel} /> : null}
      {esMaster ? (
        <nav aria-label="Pestañas de la hoja" className="mb-5 flex gap-1 overflow-x-auto pb-1">
          {visibles.map((x) => (
            <NavLink
              key={x}
              to={`${base}/${x}`}
              className={({ isActive }) => `inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-control px-3 font-semibold ${isActive ? 'bg-surface-2 text-text' : 'text-text-muted hover:text-text'}`}
            >
              {iconos[x] ? <Icon name={iconos[x].icon} color={iconos[x].color} size={18} /> : null}
              {nombres[x]}
            </NavLink>
          ))}
        </nav>
      ) : null}
      <h2 className="sr-only">{nombres[t]}</h2>
      <div className="pestana">
        {t === 'general' ? <TabGeneral {...props} /> : null}
        {t === 'habilidades' ? <TabHabilidades {...props} /> : null}
        {t === 'equipo' ? <TabEquipo {...props} /> : null}
        {t === 'inventario' ? <TabInventario {...props} /> : null}
        {t === 'misiones' ? <TabMisiones {...props} /> : null}
        {t === 'informacion' ? <TabInformacion {...props} /> : null}
        {t === 'conocidos' ? <TabConocidos {...props} /> : null}
        {t === 'secundarias' ? <TabSecundarias {...props} /> : null}
      </div>
    </SoloLectura>
  )
}
