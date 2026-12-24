import { useState } from 'react'
import { Link } from 'react-router'
import { useAccion, useDb } from '@/app/backend-context'
import type { Habilidad, HabilidadPj, Npc } from '@/data/api'
import { nickDe, useMesa } from '@/features/mesa/contexto'
import { hojaDe } from '@/features/personaje/estado'
import { formatoNumero } from '@/domain/rules/format'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { FormError, TextField } from '@/ui/form'
import { Icon } from '@/ui/Icon'
import { Badge, Card, EmptyState, Loading, PageHeader, SoloLectura } from '@/ui/misc'
import { ResourceBar } from '@/ui/ResourceBar'
import { StoredImage } from '@/ui/StoredImage'
import { useToast } from '@/ui/Toast'
import { sectionColors } from '@/ui/tokens'
import { DarDinero, DarXp, Entregar } from './Acciones'
import { AplicarEfecto, destinosDeMesa } from '@/features/efectos/Efectos'
import { useFilas } from './comun'
import { useGrupoCompleto } from './datos-mesa'

function Mejorar({ cs, nombre, cerrar }: { cs: HabilidadPj; nombre: string; cerrar: () => void }) {
  const db = useDb()
  const { toast } = useToast()
  const [bono, setBono] = useState(String(cs.dice_bonus + 1))
  const [descripcion, setDescripcion] = useState(cs.enchantment)
  const { run, busy, error } = useAccion()
  return (
    <Dialog open onClose={cerrar} title={`Mejorar ${nombre}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => db.rpc('improve_skill', { p_character_skill: cs.id, p_dice_bonus: Math.trunc(Number(bono)), p_description: descripcion }))
          if (r.ok) {
            toast('Habilidad mejorada; los veintes vuelven a 0.')
            cerrar()
          }
        }}
      >
        <FormError message={error} />
        <TextField label="Bono al dado" type="number" inputMode="numeric" value={bono} onChange={(e) => setBono(e.target.value)} />
        <TextField label="Mejora (opcional)" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        <Button type="submit" variant="primary" color={sectionColors.habilidades} disabled={busy}>
          Aplicar mejora
        </Button>
      </form>
    </Dialog>
  )
}

export function Panel() {
  const ctx = useMesa()
  const grupo = useGrupoCompleto()
  const skills = useFilas<Habilidad>('skills')
  const [entregar, setEntregar] = useState(false)
  const [xp, setXp] = useState(false)
  const [efecto, setEfecto] = useState(false)
  const [dinero, setDinero] = useState(false)
  const npcs = useFilas<Npc>('npcs', { order: [['name', 'asc']] })
  const [mejorar, setMejorar] = useState<{ cs: HabilidadPj; nombre: string } | null>(null)
  const config = ctx.config
  const pendientes = grupo.data?.filter((d) => d.pj.status === 'pending_review') ?? []
  const aprobados = grupo.data?.filter((d) => d.pj.status === 'approved') ?? []
  const necesarios = config?.modules.skillImprovement.enabled ? config.modules.skillImprovement.twentiesNeeded : null
  const listas =
    necesarios === null
      ? []
      : aprobados.flatMap((d) => d.habilidades.filter((h) => h.twenties >= necesarios).map((h) => ({ d, h, nombre: skills.data?.find((s) => s.id === h.skill_id)?.name ?? 'Habilidad' })))
  const base = `/mesa/${ctx.mesa.id}`
  return (
    <SoloLectura activo={ctx.cerrada}>
      <PageHeader
        title="Panel del máster"
        color={sectionColors.hoja}
        subtitle={`${aprobados.length} personaje(s) en juego`}
        actions={
          <>
            <Button variant="primary" color={sectionColors.equipo} onClick={() => setEntregar(true)}>
              <Icon name="regalo" color="#151315" /> Entregar
            </Button>
            <Button variant="primary" color="#f0cb7e" onClick={() => setXp(true)}>
              <Icon name="estrella" color="#151315" /> Dar XP
            </Button>
            <Button onClick={() => setDinero(true)} disabled={!config}>
              <Icon name="monedas" /> Dar dinero
            </Button>
            <Button onClick={() => setEfecto(true)} disabled={!config}>
              <Icon name="turnos" /> Aplicar efecto
            </Button>
            <Link to={`${base}/misiones`} className="inline-flex min-h-11 items-center gap-2 rounded-control border px-4 font-bold" style={{ borderColor: sectionColors.misiones, color: sectionColors.misiones }}>
              <Icon name="misiones" /> Nueva misión
            </Link>
          </>
        }
      />
      {pendientes.length > 0 ? (
        <Link to={`${base}/aprobaciones`} className="mb-4 flex items-center gap-3 rounded-card border border-jade-ink/50 bg-jade/5 p-4 font-semibold text-jade-ink">
          <Icon name="check" color="#86dcc0" />
          {pendientes.length === 1 ? '1 personaje espera tu aprobación' : `${pendientes.length} personajes esperan tu aprobación`}
          <span className="ml-auto" aria-hidden="true">
            →
          </span>
        </Link>
      ) : null}
      {listas.length > 0 ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-3 font-display text-lg font-semibold text-cian-ink">Habilidades listas para mejorar</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {listas.map(({ d, h, nombre }) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3">
                <span>
                  <strong>{nombre}</strong> de {d.pj.name} · {h.twenties} veintes
                </span>
                <Button className="ml-auto" onClick={() => setMejorar({ cs: h, nombre })}>
                  Mejorar
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <h2 className="m-0 mb-3 font-display text-xl font-semibold">Grupo</h2>
      {grupo.isPending ? <Loading /> : null}
      {grupo.data && aprobados.length === 0 ? (
        <EmptyState title="Todavía no hay personajes aprobados" body="Comparte el código de la mesa desde Miembros para que tus jugadores entren y creen su personaje." />
      ) : null}
      <ul className="m-0 grid list-none gap-3 p-0 xl:grid-cols-2" aria-label="Personajes del grupo">
        {config
          ? aprobados.map((d) => {
              const hoja = hojaDe(config, d)
              return (
                <li
                  key={d.pj.id}
                  data-personaje={d.pj.name}
                  className="relative rounded-card border border-line bg-surface-1 p-4 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brasa hover:border-brasa/60 hover:bg-surface-2"
                >
                  <div className="mb-3 flex items-center gap-3">
                    <StoredImage bucket="portraits" path={d.pj.portrait_path} alt="" fallback={d.pj.name} shape="hex" className="size-14 text-lg" />
                    <div className="min-w-0">
                      {/* Enlace «estirado»: su área cubre toda la tarjeta, y su nombre es el del personaje. */}
                      <Link to={`${base}/personaje/${d.pj.id}/general`} className="m-0 block font-display text-lg font-semibold outline-none after:absolute after:inset-0 after:rounded-card after:content-['']">
                        {d.pj.name}
                      </Link>
                      <p className="m-0 text-sm text-text-muted">
                        {d.pj.title ? <em>{d.pj.title} · </em> : null}
                        {nickDe(ctx, d.pj.user_id)}
                      </p>
                    </div>
                    <div className="ml-auto text-right">
                      <Badge color="#f0cb7e">Nivel {hoja.progreso.nivel}</Badge>
                      <p className="m-0 mt-1 text-[13px] text-text-muted tabular">{formatoNumero(d.xp)} XP</p>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {hoja.recursos.map((r) => (
                      <ResourceBar key={r.key} recurso={r} />
                    ))}
                  </div>
                </li>
              )
            })
          : null}
      </ul>
      <Entregar abierto={entregar} cerrar={() => setEntregar(false)} />
      <DarXp abierto={xp} cerrar={() => setXp(false)} />
      <DarDinero abierto={dinero} cerrar={() => setDinero(false)} />
      {efecto && config ? <AplicarEfecto config={config} elegir destinos={destinosDeMesa(aprobados.map((d) => d.pj), npcs.data ?? [])} cerrar={() => setEfecto(false)} /> : null}
      {mejorar ? <Mejorar cs={mejorar.cs} nombre={mejorar.nombre} cerrar={() => setMejorar(null)} /> : null}
    </SoloLectura>
  )
}
