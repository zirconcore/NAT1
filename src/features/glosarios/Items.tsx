import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAccion, useBackend, useDb } from '@/app/backend-context'
import type { ConjuntoItems, Habilidad, Item, ItemSkill, Modificador } from '@/data/api'
import { TIPOS_CATEGORIA } from '@/domain/rules/config'
import type { EfectoSpec } from '@/domain/rules/efectos'
import { CampoMoneda } from '@/features/dinero/Dinero'
import { EditorEfectos } from '@/features/efectos/EditorEfecto'
import { NOMBRE_TIPO } from '@/features/plantillas/PasosExtra'
import { Dialog } from '@/ui/Dialog'
import { useMesa } from '@/features/mesa/contexto'
import { formatoBono } from '@/domain/rules/format'
import { formatoMoneda } from '@/domain/rules/moneda'
import { Button } from '@/ui/Button'
import { Combobox, MultiCombobox } from '@/ui/Combobox'
import { FormError, SelectField, TextArea, TextField } from '@/ui/form'
import { TierBadge } from '@/ui/misc'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { sectionColors } from '@/ui/tokens'
import { AccionesFormulario, GlosarioPagina, nombreObjetivo, objetivosModificador, useEnvio, useFilas, useMutar, type FormProps } from './comun'

const COLOR = sectionColors.equipo

function Formulario({ inicial, cerrar }: FormProps<Item>) {
  return <FormularioItem inicial={inicial} cerrar={cerrar} />
}

/**
 * Formulario de ítem por categoría (objetivo 21). Los campos comunes van siempre; el tipo de la
 * categoría suma ranura y modificadores (equipable), usos y efectos (consumible) o contenido
 * (documento). Se usa también desde «Entregar ítem» con el nombre ya escrito.
 */
export function FormularioItem({ inicial, nombreInicial, cerrar, alGuardar }: { inicial: Item | null; nombreInicial?: string; cerrar: () => void; alGuardar?: (item: Item) => Promise<void> }) {
  const { mesa, config } = useMesa()
  const { storage } = useBackend()
  const db = useDb()
  const qc = useQueryClient()
  const m = useMutar('items')
  const ms = useMutar('item_skills')
  const { enviar, busy, error } = useEnvio(cerrar)
  const habilidades = useFilas<Habilidad>('skills', { order: [['name', 'asc']] })
  const conjuntos = useFilas<ConjuntoItems>('item_sets', { order: [['name', 'asc']] })
  const otorgadas = useQuery({
    queryKey: ['item_skills', inicial?.id],
    enabled: Boolean(inicial),
    queryFn: () => db.select<ItemSkill>('item_skills', { eq: { item_id: inicial?.id } }),
  })
  const [v, setV] = useState({
    name: inicial?.name ?? nombreInicial ?? '',
    category: inicial?.category ?? 'otro',
    tier: inicial?.tier ?? config?.tiers.at(-1)?.key ?? '',
    slot: inicial?.slot ?? '',
    weight: String(inicial?.weight ?? 0),
    value: inicial?.value ?? 0,
    description: inicial?.description ?? '',
    modifiers: inicial?.modifiers ?? ([] as Modificador[]),
    image_path: inicial?.image_path ?? null,
    uses: String(inicial?.uses ?? 1),
    on_use: inicial?.on_use ?? ([] as EfectoSpec[]),
    content: inicial?.content ?? '',
    content_image: inicial?.content_image ?? null,
    set_id: inicial?.set_id ?? '',
  })
  const [skills, setSkills] = useState<Set<string> | null>(null)
  const [creandoCat, setCreandoCat] = useState<string | null>(null)
  const elegidas = skills ?? new Set(otorgadas.data?.map((x) => x.skill_id) ?? [])
  const objetivos = config ? objetivosModificador(config) : []
  const categorias = config?.itemCategories ?? []
  const tipo = categorias.find((c) => c.key === v.category)?.kind ?? 'comun'
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const fila = {
          name: v.name.trim(),
          category: v.category,
          tier: v.tier,
          slot: tipo === 'equipable' ? v.slot || null : null,
          weight: Number(v.weight) || 0,
          value: v.value,
          description: v.description,
          modifiers: tipo === 'equipable' ? v.modifiers.filter((x) => x.target && Number.isFinite(x.value) && x.value !== 0) : [],
          image_path: v.image_path,
          uses: tipo === 'consumible' ? Math.min(999, Math.max(1, Math.trunc(Number(v.uses) || 1))) : 1,
          on_use: tipo === 'consumible' ? v.on_use : [],
          content: tipo === 'documento' ? v.content : '',
          content_image: tipo === 'documento' ? v.content_image : null,
          set_id: tipo === 'equipable' ? v.set_id || null : null,
        }
        void enviar(async () => {
          const item = inicial ? await m.actualizar<Item>(inicial.id, fila) : await m.insertar<Item>({ ...fila, mesa_id: mesa.id })
          if (skills) {
            const antes = new Set(otorgadas.data?.map((x) => x.skill_id) ?? [])
            for (const s of antes) if (!skills.has(s)) await ms.borrar({ item_id: item.id, skill_id: s })
            for (const s of skills) if (!antes.has(s)) await ms.insertar({ item_id: item.id, skill_id: s })
          }
          await alGuardar?.(item)
        })
      }}
    >
      <div className="flex items-center gap-4">
        <StoredImage bucket="mesa-assets" path={v.image_path} alt="Imagen del ítem" fallback={v.name || '?'} shape="square" className="size-20 text-xl" />
        <ImagePicker
          label="Elegir imagen"
          onPick={async (blob) => {
            const path = `${mesa.id}/items/${crypto.randomUUID()}.webp`
            await storage.upload('mesa-assets', path, blob)
            setV((x) => ({ ...x, image_path: path }))
          }}
        />
      </div>
      <TextField label="Nombre" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={80} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Combobox
          label="Categoría"
          value={v.category}
          onChange={(x) => setV({ ...v, category: x ?? 'otro' })}
          options={categorias.map((c) => ({ value: c.key, label: c.name, hint: NOMBRE_TIPO_CORTO[c.kind] }))}
          onCreate={(texto) => setCreandoCat(texto)}
          createLabel={(t) => `Nueva categoría «${t}»`}
        />
        <SelectField label="Tier" value={v.tier} onChange={(e) => setV({ ...v, tier: e.target.value })} options={(config?.tiers ?? []).map((t) => ({ value: t.key, label: t.name }))} />
        <TextField label={`Peso (${config?.weightUnit ?? 'kg'})`} type="number" inputMode="decimal" step="0.01" min={0} value={v.weight} onChange={(e) => setV({ ...v, weight: e.target.value })} />
      </div>
      {config ? <CampoMoneda config={config} label="Valor (precio de referencia)" valor={v.value} onChange={(value) => setV((x) => ({ ...x, value }))} /> : null}
      <TextArea label="Descripción" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      {tipo === 'equipable' ? (
        <>
          <Combobox
            label="Ranura"
            placeholder="No se equipa"
            allowClear
            value={v.slot || null}
            onChange={(x) => setV({ ...v, slot: x ?? '' })}
            options={(config?.equipmentSlots ?? []).map((s) => ({ value: s.key, label: s.name }))}
          />
          <fieldset className="m-0 flex flex-col gap-2 rounded-control border border-line p-3">
            <legend className="px-1 font-semibold text-text-soft">Modificadores (se aplican mientras está equipado)</legend>
            {v.modifiers.map((mod, i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
                <Combobox
                  label={`Modificador ${i + 1}`}
                  value={mod.target || null}
                  onChange={(x) => setV({ ...v, modifiers: v.modifiers.map((y, j) => (j === i ? { ...y, target: x ?? '' } : y)) })}
                  options={objetivos}
                />
                <TextField label="Valor" type="number" inputMode="numeric" value={mod.value} onChange={(e) => setV({ ...v, modifiers: v.modifiers.map((x, j) => (j === i ? { ...x, value: Math.trunc(Number(e.target.value)) } : x)) })} />
                <button type="button" className="min-h-11 rounded-control px-3 text-sm font-semibold text-[#f49a96]" onClick={() => setV({ ...v, modifiers: v.modifiers.filter((_, j) => j !== i) })}>
                  Quitar<span className="sr-only"> modificador {i + 1}</span>
                </button>
              </div>
            ))}
            <div>
              <Button onClick={() => setV({ ...v, modifiers: [...v.modifiers, { target: objetivos[0]?.value ?? '', value: 1 }] })}>Agregar modificador</Button>
            </div>
          </fieldset>
          <Combobox
            label="Conjunto"
            placeholder="Ninguno"
            allowClear
            value={v.set_id || null}
            onChange={(x) => setV({ ...v, set_id: x ?? '' })}
            options={(conjuntos.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            emptyText="Crea conjuntos en la sección Conjuntos del glosario."
          />
        </>
      ) : null}
      {tipo === 'consumible' && config ? (
        <>
          <TextField className="sm:max-w-xs" label="Usos por unidad" hint="1 = se gasta al usarla" type="number" inputMode="numeric" min={1} max={999} value={v.uses} onChange={(e) => setV({ ...v, uses: e.target.value })} />
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 font-semibold text-text-soft">Efectos al usarlo</legend>
            <EditorEfectos config={config} valor={v.on_use} onChange={(on_use) => setV((x) => ({ ...x, on_use }))} />
          </fieldset>
        </>
      ) : null}
      {tipo === 'documento' ? (
        <>
          <TextArea label="Contenido" hint="Lo que lee quien lo tiene" rows={6} value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} />
          <div className="flex items-center gap-4">
            <StoredImage bucket="mesa-assets" path={v.content_image} alt="Imagen del contenido" fallback="Sin imagen" shape="square" className="size-20 text-xs" />
            <ImagePicker
              label="Imagen del contenido"
              forma="retrato"
              onPick={async (blob) => {
                const path = `${mesa.id}/items/${crypto.randomUUID()}.webp`
                await storage.upload('mesa-assets', path, blob)
                setV((x) => ({ ...x, content_image: path }))
              }}
            />
          </div>
        </>
      ) : null}
      {habilidades.data && (tipo === 'equipable' || tipo === 'documento') ? (
        <MultiCombobox
          label={tipo === 'documento' ? 'Habilidades que enseña al leerlo' : 'Habilidades que otorga equipado'}
          values={[...elegidas]}
          onChange={(x) => setSkills(new Set(x))}
          options={habilidades.data.map((h) => ({ value: h.id, label: h.name }))}
          onCreate={async (nombre) => {
            const [nueva] = await db.insert<Habilidad>('skills', { mesa_id: mesa.id, name: nombre.trim().slice(0, 80) })
            if (nueva) {
              await qc.invalidateQueries({ queryKey: ['skills'] })
              setSkills(new Set([...elegidas, nueva.id]))
            }
          }}
          createLabel={(t) => `Crear «${t}»`}
        />
      ) : null}
      <AccionesFormulario busy={busy} error={error} color={COLOR} que={inicial?.name ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'Ítem borrado.')} />
      {creandoCat !== null ? (
        <NuevaCategoria
          nombre={creandoCat}
          cerrar={() => setCreandoCat(null)}
          creada={async (key) => {
            await qc.invalidateQueries({ queryKey: ['mesas', mesa.id] })
            setV((x) => ({ ...x, category: key }))
            setCreandoCat(null)
          }}
        />
      ) : null}
    </form>
  )
}

const NOMBRE_TIPO_CORTO: Record<string, string> = { equipable: 'equipable', consumible: 'consumible', documento: 'documento', comun: 'común' }

function NuevaCategoria({ nombre, cerrar, creada }: { nombre: string; cerrar: () => void; creada: (key: string) => Promise<void> }) {
  const db = useDb()
  const { mesa } = useMesa()
  const accion = useAccion()
  const [n, setN] = useState(nombre)
  const [kind, setKind] = useState<(typeof TIPOS_CATEGORIA)[number]>('comun')
  return (
    <Dialog open onClose={cerrar} title="Nueva categoría">
      <div className="flex flex-col gap-3">
        <FormError message={accion.error} />
        <TextField label="Nombre de la categoría" value={n} maxLength={40} onChange={(e) => setN(e.target.value)} />
        <SelectField label="Tipo de formulario" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} options={TIPOS_CATEGORIA.map((t) => ({ value: t, label: NOMBRE_TIPO[t] }))} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={cerrar}>Cancelar</Button>
          <Button
            variant="primary"
            color={COLOR}
            disabled={accion.busy || !n.trim()}
            onClick={async () => {
              const r = await accion.run(() => db.rpc<string>('add_item_category', { p_mesa: mesa.id, p_name: n, p_kind: kind }))
              if (r.ok) await creada(r.value)
            }}
          >
            Crear categoría
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

/** Conjuntos de equipo con bono al tener todas las piezas equipadas (decisión 10). */
function Conjuntos() {
  const { config } = useMesa()
  const q = useFilas<ConjuntoItems>('item_sets', { order: [['name', 'asc']] })
  const [editar, setEditar] = useState<ConjuntoItems | 'nuevo' | null>(null)
  return (
    <section aria-labelledby="conjuntos-titulo" className="mt-6">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 id="conjuntos-titulo" className="m-0 font-display text-xl font-semibold">
          Conjuntos
        </h2>
        <span className="ml-auto">
          <Button onClick={() => setEditar('nuevo')}>Nuevo conjunto</Button>
        </span>
      </div>
      {q.data?.length === 0 ? <p className="m-0 text-sm text-text-muted">Un conjunto da un bono cuando todas sus piezas están equipadas. Elige el conjunto en cada pieza.</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {q.data?.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface p-3">
            <span className="font-semibold">{c.name}</span>
            <span className="text-sm text-text-muted">
              {c.piece_count} pieza(s) · {c.bonus.map((b) => `${config ? nombreObjetivo(config, b.target) : b.target} ${formatoBono(b.value)}`).join(', ') || 'sin bono'}
            </span>
            <span className="ml-auto">
              <Button onClick={() => setEditar(c)}>
                Editar<span className="sr-only"> {c.name}</span>
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {editar ? <FormularioConjunto inicial={editar === 'nuevo' ? null : editar} cerrar={() => setEditar(null)} /> : null}
    </section>
  )
}

function FormularioConjunto({ inicial, cerrar }: { inicial: ConjuntoItems | null; cerrar: () => void }) {
  const { mesa, config } = useMesa()
  const m = useMutar('item_sets')
  const { enviar, busy, error } = useEnvio(cerrar)
  const objetivos = config ? objetivosModificador(config) : []
  const [v, setV] = useState({ name: inicial?.name ?? '', description: inicial?.description ?? '', bonus: inicial?.bonus ?? ([] as Modificador[]) })
  return (
    <Dialog open onClose={cerrar} title={inicial ? `Editar ${inicial.name}` : 'Nuevo conjunto'}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const fila = { name: v.name.trim(), description: v.description, bonus: v.bonus.filter((b) => b.target && b.value !== 0) }
          void enviar(() => (inicial ? m.actualizar(inicial.id, fila) : m.insertar({ ...fila, mesa_id: mesa.id })), inicial ? 'Conjunto guardado.' : 'Conjunto creado.')
        }}
      >
        <TextField label="Nombre del conjunto" value={v.name} maxLength={80} required onChange={(e) => setV({ ...v, name: e.target.value })} />
        <TextArea label="Descripción" rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        <fieldset className="m-0 flex flex-col gap-2 rounded-control border border-line p-3">
          <legend className="px-1 font-semibold text-text-soft">Bono con todas las piezas equipadas</legend>
          {v.bonus.map((b, i) => (
            <div key={i} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2">
              <Combobox label={`Bono ${i + 1}`} value={b.target || null} onChange={(x) => setV({ ...v, bonus: v.bonus.map((y, j) => (j === i ? { ...y, target: x ?? '' } : y)) })} options={objetivos} />
              <TextField label="Valor" type="number" inputMode="numeric" value={b.value} onChange={(e) => setV({ ...v, bonus: v.bonus.map((y, j) => (j === i ? { ...y, value: Math.trunc(Number(e.target.value)) } : y)) })} />
              <button type="button" className="min-h-11 rounded-control px-3 text-sm font-semibold text-[#f49a96]" onClick={() => setV({ ...v, bonus: v.bonus.filter((_, j) => j !== i) })}>
                Quitar<span className="sr-only"> bono {i + 1}</span>
              </button>
            </div>
          ))}
          <div>
            <Button onClick={() => setV({ ...v, bonus: [...v.bonus, { target: objetivos[0]?.value ?? '', value: 2 }] })}>Agregar bono</Button>
          </div>
        </fieldset>
        <AccionesFormulario busy={busy} error={error} color={COLOR} que={inicial?.name ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'Conjunto borrado.')} />
      </form>
    </Dialog>
  )
}

export function GlosarioItems() {
  const { config } = useMesa()
  const [tier, setTier] = useState('')
  const q = useFilas<Item>('items', { order: [['name', 'asc']] })
  const filas = q.data?.filter((i) => !tier || i.tier === tier)
  return (
    <>
    <GlosarioPagina
      titulo="Ítems"
      subtitulo="Por categoría: equipables, consumibles, documentos y comunes, con su valor."
      color={COLOR}
      icono="equipo"
      filas={filas}
      cargando={q.isPending}
      error={q.error}
      buscarEn={(i) => `${i.name} ${i.description} ${config?.itemCategories.find((c) => c.key === i.category)?.name ?? ''}`}
      textoNuevo="Nuevo ítem"
      vacio={{ titulo: tier ? 'Ningún ítem de ese tier' : 'Sin ítems todavía', cuerpo: 'Crea armas, armaduras y objetos para entregarlos.' }}
      Formulario={Formulario}
      filtros={
        <SelectField
          label="Tier"
          value={tier}
          onChange={(e) => setTier(e.target.value)}
          options={[{ value: '', label: 'Todos' }, ...(config?.tiers ?? []).map((t) => ({ value: t.key, label: t.name }))]}
        />
      }
      renderItem={(i) => {
        const t = config?.tiers.find((x) => x.key === i.tier)
        const slot = config?.equipmentSlots.find((s) => s.key === i.slot)
        return (
          <>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              {t ? <TierBadge name={t.name} color={t.color} /> : null}
              <span className="text-text-soft">{config?.itemCategories.find((c) => c.key === i.category)?.name ?? i.category}</span>
              {slot ? <span className="text-bronce">{slot.name}</span> : null}
              {i.value > 0 && config ? <span className="text-[#f0cb7e]">{formatoMoneda(config, i.value)}</span> : null}
              <span className="text-text-muted tabular">
                {Number(i.weight)} {config?.weightUnit}
              </span>
            </span>
            {i.modifiers.length > 0 && config ? (
              <span className="text-sm text-text-soft">{i.modifiers.map((x) => `${nombreObjetivo(config, x.target)} ${formatoBono(x.value)}`).join(' · ')}</span>
            ) : null}
          </>
        )
      }}
    />
    <Conjuntos />
    </>
  )
}
