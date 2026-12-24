import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { Personaje } from '@/data/api'
import { nickDe, useMesa } from '@/features/mesa/contexto'
import { useGrupoCompleto } from '@/features/glosarios/datos-mesa'
import { formatoAC, formatoBono } from '@/domain/rules/format'
import { Button } from '@/ui/Button'
import { FormError, TextArea } from '@/ui/form'
import { Badge, Card, EmptyState, Loading, PageHeader, SoloLectura } from '@/ui/misc'
import { ResourceBar } from '@/ui/ResourceBar'
import { StatCard } from '@/ui/StatCard'
import { StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'
import { useFicha } from './datos'
import { hojaDe } from './estado'

function Revisar({ pj }: { pj: Personaje }) {
  const ctx = useMesa()
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const ficha = useFicha(pj.id)
  const [comentario, setComentario] = useState('')
  const { run, busy, error } = useAccion()
  if (!ficha.data || !ctx.config) return <Loading />
  const f = ficha.data
  const hoja = hojaDe(ctx.config, { pj: f.pj, xp: f.xpTotal, holdings: f.holdings, items: f.items, secundarias: f.secundarias, conjuntos: f.conjuntos, habilidades: f.habilidades, skills: f.skills })
  const decidir = async (aprobar: boolean) => {
    const r = await run(() => db.rpc('review_character', { p_character: pj.id, p_approve: aprobar, p_comment: aprobar ? null : comentario }))
    if (r.ok) {
      await qc.invalidateQueries()
      toast(aprobar ? `${pj.name} aprobado.` : 'Le pediste cambios.')
    }
  }
  return (
    <article className="flex flex-col gap-4 rounded-card border border-line bg-surface-1 p-4" aria-labelledby={`pj-${pj.id}`} data-revision={pj.name}>
      <header className="flex flex-wrap items-center gap-3">
        <StoredImage bucket="portraits" path={pj.portrait_path} alt="" fallback={pj.name} shape="hex" className="size-14 text-lg" />
        <div>
          <h2 id={`pj-${pj.id}`} className="m-0 font-display text-xl font-semibold">
            {pj.name}
          </h2>
          <p className="m-0 text-sm text-text-muted">
            {pj.title ? <em>{pj.title} · </em> : null}de {nickDe(ctx, pj.user_id)}
            {f.raza ? ` · ${f.raza.name}` : ''}
          </p>
        </div>
        <Badge color="#f0cb7e">En revisión</Badge>
      </header>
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
        <p className="m-0 flex flex-wrap gap-4">
          {hoja.ac.map((a) => (
            <span key={a.key}>
              {a.name}: <strong className="font-display text-lg">{formatoAC(a)}</strong>
            </span>
          ))}
        </p>
        {hoja.habilidadesSecundarias.length > 0 ? (
          <p className="m-0 mt-2 text-sm text-text-soft">
            {hoja.habilidadesSecundarias.filter((h) => h.proficient || ctx.config?.secondarySkills.mode === 'free').map((h) => `${h.name} ${formatoBono(h.total)}`).join(' · ')}
          </p>
        ) : null}
        {f.debilidades.length > 0 ? <p className="m-0 mt-2 text-sm text-rosa-ink">Debilidades: {f.debilidades.map((d) => d.text).join(' · ')}</p> : null}
      </Card>
      <FormError message={error} />
      <TextArea label="Comentario para pedir cambios" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" color="#86dcc0" disabled={busy} onClick={() => void decidir(true)}>
          Aprobar<span className="sr-only"> a {pj.name}</span>
        </Button>
        <Button disabled={busy || !comentario.trim()} onClick={() => void decidir(false)}>
          Pedir cambios<span className="sr-only"> a {pj.name}</span>
        </Button>
      </div>
    </article>
  )
}

export function Aprobaciones() {
  const grupo = useGrupoCompleto()
  const pendientes = grupo.data?.filter((d) => d.pj.status === 'pending_review') ?? []
  const otros = grupo.data?.filter((d) => d.pj.status === 'draft' || d.pj.status === 'changes_requested') ?? []
  const { cerrada } = useMesa()
  return (
    <SoloLectura activo={cerrada}>
      <PageHeader title="Aprobaciones" color="#86dcc0" subtitle="Revisa cada personaje antes de que entre al juego." />
      {grupo.isPending ? <Loading /> : null}
      {grupo.data && pendientes.length === 0 ? <EmptyState title="Nada por revisar" body="Cuando un jugador envíe su personaje, aparecerá aquí." /> : null}
      <div className="flex flex-col gap-4">
        {pendientes.map((d) => (
          <Revisar key={d.pj.id} pj={d.pj} />
        ))}
      </div>
      {otros.length > 0 ? (
        <section className="mt-6">
          <h2 className="m-0 mb-2 font-display text-lg">En preparación</h2>
          <ul className="m-0 pl-5 text-text-soft">
            {otros.map((d) => (
              <li key={d.pj.id}>
                {d.pj.name} · {d.pj.status === 'draft' ? 'borrador' : 'corrigiendo'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </SoloLectura>
  )
}
