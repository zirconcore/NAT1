import { useQuery } from '@tanstack/react-query'
import { useDb } from '@/app/backend-context'
import type { MiembroGrupo } from '@/data/api'
import { nickDe, useMesa } from '@/features/mesa/contexto'
import { Badge, EmptyState, Loading, PageHeader } from '@/ui/misc'
import { StoredImage } from '@/ui/StoredImage'
import { sectionColors } from '@/ui/tokens'

/** Lo que el grupo ve de cada personaje: nombre, título, retrato y nivel (vista party). */
export function Grupo() {
  const ctx = useMesa()
  const db = useDb()
  const q = useQuery({
    queryKey: ['characters', ctx.mesa.id, 'party'],
    meta: { tables: ['characters', 'xp_entries'] },
    queryFn: () => db.rpc<MiembroGrupo[]>('party', { p_mesa: ctx.mesa.id }),
  })
  const aprobados = q.data?.filter((p) => p.status === 'approved') ?? []
  return (
    <>
      <PageHeader title="Compañeros" color={sectionColors.conocidos} subtitle={`Máster: ${nickDe(ctx, ctx.mesa.master_id)}`} />
      {q.isPending ? <Loading /> : null}
      {q.data && aprobados.length === 0 ? <EmptyState title="Todavía no hay personajes aprobados" /> : null}
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3" aria-label="Personajes del grupo">
        {aprobados.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-card border border-line bg-surface-1 p-4">
            <StoredImage bucket="portraits" path={p.portrait_path} alt="" fallback={p.name} shape="hex" className="size-14 text-lg" />
            <div className="min-w-0">
              <p className="m-0 font-display text-lg font-semibold">{p.name}</p>
              {p.title ? <p className="m-0 text-sm italic text-brasa-ink">{p.title}</p> : null}
              <p className="m-0 text-sm text-text-muted">{nickDe(ctx, p.user_id)}</p>
            </div>
            <Badge color="#f0cb7e">Nivel {p.level}</Badge>
          </li>
        ))}
      </ul>
    </>
  )
}
