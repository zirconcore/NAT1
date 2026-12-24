import { sebastianDemo, equipoDemo } from '@/domain/fixtures/personajes'
import { reminiscencia } from '@/domain/presets/reminiscencia'
import { formatoAC, formatoBono, formatoNumero } from '@/domain/rules/format'
import { calcularHoja } from '@/domain/rules/sheet'
import { Button } from '@/ui/Button'
import { Icon, type IconName } from '@/ui/Icon'
import { ResourceBar } from '@/ui/ResourceBar'
import { SectionPanel } from '@/ui/SectionPanel'
import { StatCard } from '@/ui/StatCard'
import { sectionColors } from '@/ui/tokens'

const secciones: { nombre: string; icono: IconName; color: string }[] = [
  { nombre: 'Hoja', icono: 'hoja', color: sectionColors.hoja },
  { nombre: 'Habilidades', icono: 'habilidades', color: sectionColors.habilidades },
  { nombre: 'Equipo', icono: 'equipo', color: sectionColors.equipo },
  { nombre: 'Inventario y baúl', icono: 'inventario', color: sectionColors.inventario },
  { nombre: 'Misiones', icono: 'misiones', color: sectionColors.misiones },
  { nombre: 'Información', icono: 'informacion', color: sectionColors.informacion },
  { nombre: 'Conocidos', icono: 'conocidos', color: sectionColors.conocidos },
  { nombre: 'Debilidades', icono: 'debilidades', color: sectionColors.debilidades },
]

export function DemoHoja() {
  const hoja = calcularHoja(reminiscencia, sebastianDemo)
  const { progreso } = hoja
  const umbral = reminiscencia.proficiency.mode === 'auto_threshold' ? reminiscencia.proficiency.threshold : null
  const tierColor = (key: string) => reminiscencia.tiers.find((t) => t.key === key)

  return (
    <div className="flex min-h-dvh flex-wrap bg-bg text-text">
      <nav aria-label="Secciones de la hoja" className="flex flex-[1_1_228px] flex-col gap-5 border-line bg-sidebar px-4 py-6 lg:border-r">
        <div className="flex items-center gap-2.5 px-2">
          <Icon name="forja" color="#f08a5d" size={30} />
          <div>
            <p className="m-0 font-display text-xl font-bold">Grimorio</p>
            <p className="m-0 text-[13px] text-text-muted">Ecos de Valdren</p>
          </div>
        </div>
        <ul className="m-0 flex list-none flex-wrap gap-0.5 p-0 lg:flex-col">
          {secciones.map((s, i) => (
            <li key={s.nombre}>
              <a
                href="#"
                aria-current={i === 0 ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-control px-3 ${i === 0 ? 'bg-surface-2 font-bold text-text' : 'text-text-muted hover:text-text'}`}
              >
                <Icon name={s.icono} color={s.color} size={18} />
                {s.nombre}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-5 px-5 py-7 md:px-9">
        <header className="flex flex-wrap items-center gap-5">
          <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true" className="flex-none">
            <path d="M44 3 80 24v40L44 85 8 64V24Z" fill="#1d1a1d" stroke="#f08a5d" strokeWidth="1.5" strokeLinejoin="round" />
            <text x="44" y="56" textAnchor="middle" fontFamily="Literata Variable, serif" fontSize="34" fontWeight="600" fill="#f0ebe6">S</text>
          </svg>
          <div className="min-w-0 flex-[1_1_260px]">
            <h1 className="m-0 font-display text-4xl font-bold leading-tight">Sebastián</h1>
            <p className="m-0 mt-1 text-text-muted">
              <span className="font-display text-lg italic text-brasa-ink">El Errante</span> · Humano · Nivel {progreso.nivel} · 25 años · 1,80 m
            </p>
          </div>
          <div className="w-full max-w-sm flex-[1_1_280px]">
            <div className="flex justify-between">
              <span className="text-text-muted">Experiencia</span>
              <span className="font-bold tabular-nums">
                {formatoNumero(progreso.xp)} / {progreso.hasta === null ? '—' : formatoNumero(progreso.hasta)}
              </span>
            </div>
            <div aria-hidden="true" className="mt-2 h-2 rounded-full bg-track">
              <div className="h-2 rounded-full bg-ambar" style={{ width: `${Math.round(progreso.fraccion * 100)}%` }} />
            </div>
            {progreso.faltan !== null ? (
              <p className="m-0 mt-1.5 text-[13px] text-text-muted">
                Faltan {formatoNumero(progreso.faltan)} para nivel {progreso.nivel + 1}
              </p>
            ) : null}
          </div>
        </header>

        <section aria-label="Recursos" className="flex flex-wrap gap-3.5">
          {hoja.recursos.map((r) => (
            <div key={r.key} className="flex-[1_1_200px]">
              <ResourceBar recurso={r} />
            </div>
          ))}
        </section>

        <div className="flex flex-wrap items-start gap-5">
          <section aria-labelledby="titulo-estadisticas" className="flex min-w-0 flex-[999_1_520px] flex-col gap-3.5">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 id="titulo-estadisticas" className="m-0 font-display text-2xl font-semibold">Estadísticas</h2>
              <span className="ml-auto text-sm text-text-muted">
                Competencia {formatoBono(hoja.competencia)}
                {umbral !== null ? ` desde base ${umbral}` : ''}
              </span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {hoja.principales.map((p) => (
                <StatCard key={p.key} linea={p} />
              ))}
            </div>
          </section>

          <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-3.5">
            <SectionPanel title="Armor class" icon="escudo" color={sectionColors.armorClass}>
              <dl className="m-0 flex flex-col gap-1.5">
                {hoja.ac.map((a) => (
                  <div key={a.key} className="flex items-baseline justify-between">
                    <dt className="text-text-muted">{a.name}</dt>
                    <dd className="m-0 font-display text-[22px] font-bold tabular-nums">{formatoAC(a)}</dd>
                  </div>
                ))}
              </dl>
            </SectionPanel>

            <SectionPanel title="Equipado" icon="equipo" color={sectionColors.equipo}>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {equipoDemo.map((item) => (
                  <li key={item.nombre}>
                    <span className="font-bold">{item.nombre}</span>{' '}
                    <span className="text-[13px]" style={{ color: tierColor(item.tier)?.color }}>
                      · Tier {tierColor(item.tier)?.name}
                    </span>
                    <br />
                    <span className="text-sm text-text-muted">
                      {item.ranura} · {item.efecto}
                    </span>
                  </li>
                ))}
              </ul>
            </SectionPanel>

            <SectionPanel title="Golpe sísmico" icon="habilidades" color={sectionColors.habilidades}>
              <p className="m-0 text-sm text-text-muted">3 de maná · +3 al dado · veintes 7 / 10</p>
              <div aria-hidden="true" className="mt-2 h-1.5 rounded-full bg-track">
                <div className="h-1.5 w-[70%] rounded-full bg-cian" />
              </div>
              <Button variant="primary" color={sectionColors.habilidades} className="mt-3 w-full">
                Sumar un veinte
              </Button>
            </SectionPanel>
          </aside>
        </div>
      </main>
    </div>
  )
}
