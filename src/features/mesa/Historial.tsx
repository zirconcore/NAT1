import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useAccion, useDb } from '@/app/backend-context'
import type { CambioHistorial, Habilidad, Item, Personaje } from '@/data/api'
import { DbError } from '@/data/db'
import { Button } from '@/ui/Button'
import { ConfirmDialog, Dialog } from '@/ui/Dialog'
import { CheckboxField, FormError, SelectField, TextArea, TextField } from '@/ui/form'
import { Badge, Card, EmptyState, ErrorBox, Loading, PageHeader } from '@/ui/misc'
import { useToast } from '@/ui/Toast'
import { mensajeDeError } from '@/lib/errors'
import { nickDe, useMesa } from './contexto'
import { CATEGORIAS, describirCambio, valorLegible, type DetalleCambio, type NombresHistorial } from './historial-texto'

const COLOR = '#c9b8f0'
const LIMITE = 500
const fecha = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })

/** Historial de cambios de la mesa: quién hizo qué y cuándo, con editar y revertir (objetivo 9). */
export function Historial() {
  const ctx = useMesa()
  const db = useDb()
  const [actor, setActor] = useState('')
  const [tabla, setTabla] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [editar, setEditar] = useState<CambioHistorial | null>(null)
  const [revertir, setRevertir] = useState<CambioHistorial | null>(null)

  const datos = useQuery({
    queryKey: ['historial', ctx.mesa.id],
    meta: { tables: ['historial', 'characters', 'items', 'skills'] },
    queryFn: async () => {
      const eq = { mesa_id: ctx.mesa.id }
      const [cambios, pjs, items, habilidades] = await Promise.all([
        db.select<CambioHistorial>('historial', { eq, order: [['created_at', 'desc']], limit: LIMITE }),
        db.select<Personaje>('characters', { eq }),
        db.select<Item>('items', { eq }),
        db.select<Habilidad>('skills', { eq }),
      ])
      return { cambios, pjs, items, habilidades }
    },
  })

  const nombres = useMemo<NombresHistorial>(() => {
    const d = datos.data
    const recursos = new Map((ctx.config?.resources ?? []).map((r) => [r.key, r.name]))
    return {
      personaje: (id) => d?.pjs.find((p) => p.id === id)?.name ?? null,
      item: (id) => d?.items.find((i) => i.id === id)?.name ?? null,
      habilidad: (id) => d?.habilidades.find((h) => h.id === id)?.name ?? null,
      recurso: (k) => recursos.get(k) ?? k,
    }
  }, [datos.data, ctx.config])

  if (datos.isPending) return <Loading />
  if (datos.error) return <ErrorBox message={mensajeDeError(datos.error)} onRetry={() => void datos.refetch()} />

  const cambios = datos.data.cambios.filter((c) => {
    if (actor && c.actor_id !== actor) return false
    if (tabla && c.tabla !== tabla) return false
    const dia = c.created_at.slice(0, 10)
    if (desde && dia < desde) return false
    if (hasta && dia > hasta) return false
    return true
  })
  const tablas = [...new Set(datos.data.cambios.map((c) => c.tabla))]

  return (
    <>
      <PageHeader title="Historial" color={COLOR} subtitle="Cada cambio de los personajes y de la mesa, con quién lo hizo. Puedes corregirlo o deshacerlo." />
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SelectField
            label="Quién"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            options={[{ value: '', label: 'Todos' }, ...ctx.miembros.map((m) => ({ value: m.user_id, label: m.perfil?.nickname ?? 'Sin nick' }))]}
          />
          <SelectField
            label="Tipo"
            value={tabla}
            onChange={(e) => setTabla(e.target.value)}
            options={[{ value: '', label: 'Todos' }, ...tablas.map((t) => ({ value: t, label: CATEGORIAS[t] ?? t }))]}
          />
          <TextField label="Desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          <TextField label="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
      </Card>
      {cambios.length === 0 ? (
        <EmptyState title="Sin cambios" body={datos.data.cambios.length === 0 ? 'Cuando alguien cambie algo aparecerá aquí.' : 'Ningún cambio coincide con los filtros.'} />
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Cambios">
          {cambios.map((c) => {
            const { texto, detalles } = describirCambio(c, nombres)
            return (
              <li key={c.id} data-cambio className="rounded-card border border-line bg-surface p-3">
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 font-semibold">{texto}</p>
                    <p className="m-0 text-sm text-text-muted">
                      {nickDe(ctx, c.actor_id)} · <time dateTime={c.created_at}>{fecha.format(new Date(c.created_at))}</time> · {CATEGORIAS[c.tabla] ?? c.tabla}
                    </p>
                  </div>
                  {c.revertido_at ? <Badge>Revertido</Badge> : null}
                  {!c.revertido_at ? (
                    <div className="flex gap-2">
                      {c.op === 'UPDATE' && detalles.length > 0 ? (
                        <Button onClick={() => setEditar(c)}>
                          Editar<span className="sr-only"> el cambio: {texto}</span>
                        </Button>
                      ) : null}
                      <Button onClick={() => setRevertir(c)}>
                        Revertir<span className="sr-only"> el cambio: {texto}</span>
                      </Button>
                    </div>
                  ) : null}
                </div>
                {detalles.length > 0 ? <Detalles detalles={detalles} recurso={nombres.recurso} /> : null}
              </li>
            )
          })}
        </ol>
      )}
      {datos.data.cambios.length >= LIMITE ? <p className="mt-3 text-sm text-text-muted">Se muestran los últimos {LIMITE} cambios.</p> : null}
      {editar ? <EditarCambio cambio={editar} cerrar={() => setEditar(null)} recurso={nombres.recurso} /> : null}
      {revertir ? <RevertirCambio cambio={revertir} texto={describirCambio(revertir, nombres).texto} cerrar={() => setRevertir(null)} /> : null}
    </>
  )
}

function etiqueta(d: DetalleCambio, recurso: (k: string) => string) {
  if (!d.clave) return d.campo
  return d.campo === 'resource_spent' ? `${recurso(d.clave)} (gastado)` : `${d.campo} · ${d.clave}`
}

function Detalles({ detalles, recurso }: { detalles: DetalleCambio[]; recurso: (k: string) => string }) {
  return (
    <details className="mt-2 text-sm">
      <summary className="min-h-11 cursor-pointer content-center text-text-soft">Ver detalle</summary>
      <table className="mt-1 w-full border-collapse text-left">
        <thead>
          <tr className="text-text-muted">
            <th className="py-1 pr-3 font-semibold">Campo</th>
            <th className="py-1 pr-3 font-semibold">Antes</th>
            <th className="py-1 font-semibold">Después</th>
          </tr>
        </thead>
        <tbody>
          {detalles.map((d) => (
            <tr key={`${d.campo}.${d.clave ?? ''}`} className="border-t border-line align-top">
              <td className="py-1 pr-3">{etiqueta(d, recurso)}</td>
              <td className="py-1 pr-3 tabular break-all">{valorLegible(d.antes)}</td>
              <td className="py-1 tabular break-all">{valorLegible(d.despues)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

const esObjeto = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** Corrige el valor que dejó un cambio. Solo toca las columnas que ese cambio modificó. */
function EditarCambio({ cambio, cerrar, recurso }: { cambio: CambioHistorial; cerrar: () => void; recurso: (k: string) => string }) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const { detalles } = describirCambio(cambio, { personaje: () => null, item: () => null, habilidad: () => null, recurso })
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(detalles.map((d) => [`${d.campo}.${d.clave ?? ''}`, typeof d.despues === 'object' && d.despues !== null ? JSON.stringify(d.despues) : String(d.despues ?? '')])),
  )
  const [errorLocal, setErrorLocal] = useState<string | null>(null)

  const convertir = (original: unknown, texto: string): unknown => {
    if (typeof original === 'number') {
      const n = Number(texto)
      if (!Number.isFinite(n)) throw new Error('número')
      return n
    }
    if (typeof original === 'boolean') return texto === 'true'
    if (typeof original === 'string' || original === null) return texto === '' && original === null ? null : texto
    return JSON.parse(texto)
  }

  return (
    <Dialog open onClose={cerrar} title="Editar el cambio">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          setErrorLocal(null)
          let pedido: Record<string, unknown>
          try {
            const actual = (await db.select<Record<string, unknown>>(cambio.tabla, { eq: { id: cambio.fila_id } }))[0] ?? {}
            pedido = {}
            for (const d of detalles) {
              const v = convertir(d.despues ?? d.antes, valores[`${d.campo}.${d.clave ?? ''}`] ?? '')
              if (d.clave) {
                const base = (pedido[d.campo] as Record<string, unknown> | undefined) ?? (esObjeto(actual[d.campo]) ? { ...(actual[d.campo] as Record<string, unknown>) } : {})
                base[d.clave] = v
                pedido[d.campo] = base
              } else {
                pedido[d.campo] = v
              }
            }
          } catch {
            setErrorLocal('Algún valor no tiene el formato correcto.')
            return
          }
          const r = await accion.run(() => db.rpc('edit_change', { p_id: cambio.id, p_valores: pedido }))
          if (r.ok) {
            await qc.invalidateQueries()
            toast('Cambio corregido.')
            cerrar()
          }
        }}
      >
        <p className="m-0 text-text-soft">Escribe el valor correcto. El cambio queda registrado en el historial.</p>
        <FormError message={errorLocal ?? accion.error} />
        {detalles.map((d) => {
          const k = `${d.campo}.${d.clave ?? ''}`
          const original = d.despues ?? d.antes
          const label = etiqueta(d, recurso)
          if (typeof original === 'boolean')
            return <CheckboxField key={k} label={label} checked={valores[k] === 'true'} onChange={(e) => setValores({ ...valores, [k]: String(e.target.checked) })} />
          if (typeof original === 'object' && original !== null)
            return <TextArea key={k} label={label} hint="Formato JSON" value={valores[k] ?? ''} onChange={(e) => setValores({ ...valores, [k]: e.target.value })} />
          return (
            <TextField
              key={k}
              label={label}
              hint={`Antes: ${valorLegible(d.antes)}`}
              type={typeof original === 'number' ? 'number' : 'text'}
              value={valores[k] ?? ''}
              onChange={(e) => setValores({ ...valores, [k]: e.target.value })}
            />
          )
        })}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button type="submit" variant="primary" color={COLOR} disabled={accion.busy}>
            Guardar corrección
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** Deshace un cambio. Si después hubo otros cambios sobre lo mismo, avisa y deja forzar. */
function RevertirCambio({ cambio, texto, cerrar }: { cambio: CambioHistorial; texto: string; cerrar: () => void }) {
  const db = useDb()
  const qc = useQueryClient()
  const { toast } = useToast()
  const accion = useAccion()
  const [conflicto, setConflicto] = useState(false)
  const hacer = async (forzar: boolean) => {
    let choco = false
    const r = await accion.run(async () => {
      try {
        return await db.rpc('revert_change', { p_id: cambio.id, p_forzar: forzar })
      } catch (e) {
        if (e instanceof DbError && e.message === 'HISTORIAL_CONFLICTO' && !forzar) choco = true
        throw e
      }
    })
    if (r.ok) {
      await qc.invalidateQueries()
      toast('Cambio revertido.')
      cerrar()
    } else if (choco) {
      accion.setError(null)
      setConflicto(true)
    }
  }
  return (
    <ConfirmDialog
      open
      onClose={cerrar}
      title={conflicto ? 'Hubo cambios después' : 'Revertir este cambio'}
      confirmLabel={conflicto ? 'Revertir igual' : 'Revertir'}
      busy={accion.busy}
      body={
        <>
          <p className="m-0">«{texto}»</p>
          {conflicto ? (
            <p className="m-0 mt-2">Alguien cambió lo mismo después. Si lo reviertes igual, se pierde también lo que vino después en esos campos.</p>
          ) : (
            <p className="m-0 mt-2">Vuelve todo a como estaba antes de este cambio.</p>
          )}
          <FormError message={accion.error} />
        </>
      }
      onConfirm={() => void hacer(conflicto)}
    />
  )
}
