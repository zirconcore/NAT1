import { useState } from 'react'
import { useAccion, useBackend, useDb } from '@/app/backend-context'
import type { Habilidad, HabilidadPj, Holding, Item, Npc, Raza } from '@/data/api'
import type { TemplateConfig } from '@/domain/rules/config'
import { xpParaNivel } from '@/domain/rules/levels'
import { calcularHoja } from '@/domain/rules/sheet'
import { EfectosActivos } from '@/features/efectos/Efectos'
import { useMesa } from '@/features/mesa/contexto'
import { TablaArmorClass } from '@/features/personaje/ArmorClass'
import { SelectField, TextArea, TextField } from '@/ui/form'
import { ImagePicker, StoredImage } from '@/ui/StoredImage'
import { sectionColors } from '@/ui/tokens'
import { AccionesFormulario, EditorStats, GlosarioPagina, useEnvio, useFilas, useMutar, type FormProps } from './comun'
import { Conocidos } from './Conocidos'

const COLOR = sectionColors.conocidos

function Pertenencias({ npc }: { npc: Npc }) {
  const db = useDb()
  const holdings = useFilas<Holding>('holdings', { eq: { npc_id: npc.id } })
  const items = useFilas<Item>('items')
  const cs = useFilas<HabilidadPj>('character_skills', { eq: { npc_id: npc.id } })
  const skills = useFilas<Habilidad>('skills')
  const m = useMutar('holdings')
  const { run } = useAccion()
  const nombre = (id: string | null) => items.data?.find((i) => i.id === id)?.name ?? 'Objeto'
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <h3 className="m-0 mb-2 text-base font-bold text-bronce">Objetos</h3>
        {holdings.data?.length ? null : <p className="m-0 text-sm text-text-muted">Nada todavía. Usa «Entregar» en el panel.</p>}
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {holdings.data?.map((h) => (
            <li key={h.id} className="flex items-center gap-2 text-sm">
              <span>
                {h.custom_name ?? nombre(h.item_id)} ×{h.quantity}
              </span>
              <button
                type="button"
                className="ml-auto min-h-11 px-2 font-semibold text-[#f49a96]"
                onClick={() => void run(async () => {
                  await db.rpc('revoke_holding', { p_holding: h.id, p_qty: h.quantity })
                  await m.refrescar()
                })}
              >
                Quitar<span className="sr-only"> {nombre(h.item_id)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="m-0 mb-2 text-base font-bold text-cian-ink">Habilidades</h3>
        {cs.data?.length ? null : <p className="m-0 text-sm text-text-muted">Ninguna.</p>}
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          {cs.data?.map((c) => (
            <li key={c.id}>{skills.data?.find((s) => s.id === c.skill_id)?.name}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Formulario({ inicial, cerrar }: FormProps<Npc>) {
  const { mesa, config } = useMesa()
  const { storage } = useBackend()
  const m = useMutar('npcs')
  const razas = useFilas<Raza>('races', { order: [['name', 'asc']] })
  const { enviar, busy, error } = useEnvio(cerrar)
  const [v, setV] = useState({
    name: inicial?.name ?? '',
    description: inicial?.description ?? '',
    history: inicial?.history ?? '',
    race_id: inicial?.race_id ?? '',
    level: String(inicial?.level ?? 1),
    stats: inicial?.stats ?? {},
    known_info: inicial?.known_info ?? '',
    photo_path: inicial?.photo_path ?? null,
  })
  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          const fila = { ...v, name: v.name.trim(), race_id: v.race_id || null, level: Math.trunc(Number(v.level)) || 1 }
          void enviar(() => (inicial ? m.actualizar(inicial.id, fila) : m.insertar({ ...fila, mesa_id: mesa.id })))
        }}
      >
        <div className="flex items-center gap-4">
          <StoredImage bucket="mesa-assets" path={v.photo_path} alt="Foto del NPC" fallback={v.name || '?'} shape="hex" className="size-20 text-xl" />
          <ImagePicker
            label="Elegir foto"
            onPick={async (blob) => {
              const path = `${mesa.id}/npcs/${crypto.randomUUID()}.webp`
              await storage.upload('mesa-assets', path, blob)
              setV((x) => ({ ...x, photo_path: path }))
            }}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem_6rem]">
          <TextField label="Nombre" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required maxLength={80} />
          <SelectField label="Raza" value={v.race_id} onChange={(e) => setV({ ...v, race_id: e.target.value })} options={[{ value: '', label: '—' }, ...(razas.data ?? []).map((r) => ({ value: r.id, label: r.name }))]} />
          <TextField label="Nivel" type="number" inputMode="numeric" value={v.level} onChange={(e) => setV({ ...v, level: e.target.value })} />
        </div>
        <TextArea label="Descripción" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        <TextArea label="Historia" rows={4} value={v.history} onChange={(e) => setV({ ...v, history: e.target.value })} />
        <TextArea label="Lo que saben los jugadores" rows={3} value={v.known_info} onChange={(e) => setV({ ...v, known_info: e.target.value })} />
        {config ? (
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 font-semibold text-text-soft">Estadísticas</legend>
            <EditorStats config={config} valor={v.stats} onChange={(stats) => setV({ ...v, stats })} />
          </fieldset>
        ) : null}
        <AccionesFormulario busy={busy} error={error} color={COLOR} que={inicial?.name ?? ''} puedeBorrar={Boolean(inicial)} onBorrar={() => enviar(() => m.borrar({ id: inicial?.id }), 'NPC borrado.')} />
      </form>
      {inicial ? (
        <>
          <section aria-label="Pertenencias del NPC">
            <Pertenencias npc={inicial} />
          </section>
          {config ? <CombateNpc npc={inicial} config={config} /> : null}
          <section>
            <h3 className="m-0 mb-3 font-display text-lg text-violeta-ink">Conocidos</h3>
            <Conocidos desde={{ npc_id: inicial.id }} />
          </section>
        </>
      ) : null}
    </div>
  )
}

/** Armor class editable y efectos activos del NPC (objetivos 17 y 20). */
function CombateNpc({ npc, config }: { npc: Npc; config: TemplateConfig }) {
  const hoja = calcularHoja(config, {
    xp: xpParaNivel(config, npc.level),
    base: npc.stats,
    equipados: [],
    buffs: npc.buffs ?? {},
    gastos: npc.resource_spent ?? {},
    maximos: {},
    habilidadesSecundarias: [],
    acOverrides: npc.ac_overrides ?? {},
  })
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 font-display text-lg text-violeta-ink">En combate</h3>
      <TablaArmorClass ac={hoja.ac} esMaster destino={{ character_id: null, npc_id: npc.id }} />
      <EfectosActivos config={config} esMaster destino={{ character_id: null, npc_id: npc.id, nombre: npc.name }} />
    </section>
  )
}

export function GlosarioNpcs() {
  const q = useFilas<Npc>('npcs', { order: [['name', 'asc']] })
  return (
    <GlosarioPagina
      titulo="NPC"
      subtitulo="Solo tú los ves. Pueden recibir ítems, habilidades y XP."
      color={COLOR}
      icono="mascara"
      filas={q.data}
      cargando={q.isPending}
      error={q.error}
      buscarEn={(n) => `${n.name} ${n.description} ${n.history}`}
      textoNuevo="Nuevo NPC"
      vacio={{ titulo: 'Sin NPC todavía', cuerpo: 'Crea aliados, villanos y comerciantes.' }}
      Formulario={Formulario}
      renderItem={(n) => (
        <>
          <span className="text-sm text-violeta-ink">Nivel {n.level}</span>
          {n.description ? <span className="line-clamp-2 text-sm text-text-muted">{n.description}</span> : null}
        </>
      )}
    />
  )
}
