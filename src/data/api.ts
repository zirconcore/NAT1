import type { EfectoSpec } from '@/domain/rules/efectos'
import type { TemplateConfig } from '@/domain/rules/config'

/** Filas de las tablas (spec §4). Las columnas jsonb llegan ya parseadas. */
export type Mesa = {
  id: string
  name: string
  code: string
  master_id: string
  template_id: string | null
  config: TemplateConfig | null
  setup_completed_at: string | null
  config_locked_at: string | null
  /** Con la mesa cerrada nadie cambia nada de los personajes (modificaciones, objetivo 6). */
  closed_at: string | null
  created_at: string
}
export type Miembro = { mesa_id: string; user_id: string; role: 'master' | 'player'; joined_at: string }
export type Perfil = { id: string; first_name: string; last_name: string; nickname: string; avatar_path: string | null }
export type Plantilla = { id: string; owner_id: string | null; name: string; base: 'dnd5e' | 'reminiscencia' | 'custom'; config: TemplateConfig }
export type Evento = {
  id: string
  mesa_id: string
  actor_id: string | null
  recipient_id: string | null
  kind: string
  payload: Record<string, unknown>
  read_at: string | null
  created_at: string
}

export type Habilidad = {
  id: string
  mesa_id: string
  name: string
  description: string
  cost_amount: number | null
  cost_resource: string | null
  cost_note: string
  kind: 'activa' | 'pasiva'
  activation_die: number
  activation_min: number
  target_mode: 'self' | 'one' | 'many' | 'group'
  effects: EfectoSpec[]
  /** Efectos según el resultado de la tirada de activación. */
  outcomes: { from: number; to: number; effects: EfectoSpec[] }[]
}
export type Evolucion = { mesa_id: string; from_skill: string; to_skill: string }
export type Raza = { id: string; mesa_id: string; name: string; description: string; stats: Record<string, number> | null; image_path: string | null }
export type Modificador = { target: string; value: number }
export type Item = {
  id: string
  mesa_id: string
  name: string
  image_path: string | null
  tier: string
  description: string
  slot: string | null
  weight: number
  modifiers: Modificador[]
  /** Clave de config.itemCategories; su tipo decide los campos del formulario. */
  category: string
  /** Precio de referencia en la unidad mínima de la moneda. */
  value: number
  /** Usos por unidad (consumibles). */
  uses: number
  on_use: EfectoSpec[]
  content: string
  content_image: string | null
  set_id: string | null
}
export type ConjuntoItems = { id: string; mesa_id: string; name: string; description: string; bonus: Modificador[]; piece_count: number }
export type ItemSkill = { item_id: string; skill_id: string }
export type Npc = {
  id: string
  mesa_id: string
  photo_path: string | null
  name: string
  description: string
  history: string
  race_id: string | null
  level: number
  stats: Record<string, number>
  known_info: string
  buffs: Record<string, number>
  resource_spent: Record<string, number>
  ac_overrides: Record<string, { base?: number; ajuste?: number; motivo?: string }>
  money: number
}
export type Relacion = {
  id: string
  mesa_id: string
  from_character_id: string | null
  from_npc_id: string | null
  to_character_id: string | null
  to_npc_id: string | null
  to_name: string | null
  target_label: string
  affinity: 'amistad' | 'neutral' | 'enemistad'
  note: string
}
export type Nota = { id: string; mesa_id: string; author_id: string; character_id: string | null; title: string; body: string; updated_at: string }
export type Mision = { id: string; mesa_id: string; name: string; description: string; reward: string; deadline: string }
export type Asignacion = { id: string; mission_id: string; character_id: string; status: 'pendiente' | 'completada' | 'incumplida' }

export type EstadoPj = 'draft' | 'pending_review' | 'changes_requested' | 'approved'
export type Personaje = {
  id: string
  mesa_id: string
  user_id: string
  race_id: string | null
  name: string
  nickname: string | null
  title: string | null
  age: number | null
  height: number | null
  portrait_path: string | null
  status: EstadoPj
  review_comment: string | null
  submitted_at: string | null
  approved_at: string | null
  base_stats: Record<string, number>
  resource_overrides: Record<string, number>
  resource_spent: Record<string, number>
  buffs: Record<string, number>
  ac_overrides: Record<string, { base?: number; ajuste?: number; motivo?: string }>
  money: number
  archived_at: string | null
  /** Las reglas cambiaron y el reparto ya no cumple: el máster lo revisa (objetivo 8). */
  por_ajustar: boolean
  updated_at: string
}
export type Ubicacion = 'inventario' | 'baul' | 'equipado'
export type Holding = {
  id: string
  mesa_id: string
  character_id: string | null
  npc_id: string | null
  item_id: string | null
  custom_name: string | null
  custom_description: string | null
  custom_weight: number | null
  quantity: number
  location: Ubicacion
  slot: string | null
  /** Usos que le quedan a la unidad empezada (null = entera). */
  charges: number | null
}
export type HabilidadPj = {
  id: string
  character_id: string | null
  npc_id: string | null
  skill_id: string
  dice_bonus: number
  enchantment: string
  twenties: number
}
export type Secundaria = {
  id: string
  character_id: string | null
  npc_id: string | null
  key: string | null
  name: string
  stat_key: string | null
  proficient: boolean
  extra_bonus: number
}
export type Debilidad = { id: string; character_id: string; text: string }
export type XpEntrada = { id: string; character_id: string | null; npc_id: string | null; amount: number; reason: string; created_at: string }
export type MiembroGrupo = { id: string; user_id: string; name: string; title: string | null; portrait_path: string | null; level: number; status: EstadoPj }

/** Código de mesa visible: K7QXM2 → K7Q-XM2. */
export const codigoVisible = (c: string) => `${c.slice(0, 3)}-${c.slice(3)}`

/** Un cambio registrado por la base (objetivo 9). antes/despues son la fila completa. */
export type CambioHistorial = {
  id: string
  mesa_id: string
  actor_id: string | null
  character_id: string | null
  tabla: string
  fila_id: string
  op: 'INSERT' | 'UPDATE' | 'DELETE'
  antes: Record<string, unknown> | null
  despues: Record<string, unknown> | null
  revertido_at: string | null
  revertido_por: string | null
  created_at: string
}

export type Combate = {
  id: string
  mesa_id: string
  status: 'iniciativa' | 'en_curso' | 'terminado'
  round: number
  current_index: number
  created_at: string
}
export type ParticipanteCombate = {
  id: string
  combat_id: string
  mesa_id: string
  character_id: string | null
  npc_id: string | null
  name: string
  initiative: number | null
  tiebreak: number[]
  virtual: boolean
  order_index: number | null
}
export type Tirada = { expr: string; rolls: number[]; plus: number; total: number }

export type LadoIntercambio = { money: number; items: { holding_id: string; item_id: string | null; name: string; qty: number }[] }
export type Intercambio = {
  id: string
  mesa_id: string
  from_character: string
  to_character: string
  status: 'pendiente' | 'aceptado' | 'rechazado' | 'cancelado'
  /** A quién le toca responder. */
  turn: 'from' | 'to'
  give: LadoIntercambio
  ask: LadoIntercambio
  history: { by: 'from' | 'to'; give: LadoIntercambio; ask: LadoIntercambio; note: string; at: string }[]
  note: string
  created_at: string
  updated_at: string
}

export type Grupo = { id: string; mesa_id: string; name: string; description: string; icon_path: string | null; created_at: string }
export type MiembroDeGrupo = {
  id: string
  group_id: string
  character_id: string | null
  npc_id: string | null
  role: 'lider' | 'colider' | 'integrante'
  status: 'activo' | 'invitado' | 'propuesto'
  joined_at: string
}
export type TipoNegocio = 'tienda' | 'taller' | 'taberna' | 'gremio' | 'ruta' | 'servicios' | 'otro'
export type Negocio = {
  id: string
  mesa_id: string
  name: string
  kind: TipoNegocio
  description: string
  logo_path: string | null
  status: 'propuesto' | 'activo' | 'pausado' | 'cerrado'
  commission_pct: number
  maintenance: number
  maintenance_period: 'sesion' | 'dia' | 'semana' | 'mes'
  performance_roll: boolean
  proposed_by: string | null
}
export type RolNegocio = 'dueno' | 'socio' | 'empleado' | 'proveedor' | 'cliente'
export type InvolucradoNegocio = { id: string; business_id: string; character_id: string | null; npc_id: string | null; group_id: string | null; role: RolNegocio; share_pct: number }
export type CobroNegocio = {
  id: string
  business_id: string
  label: string
  amount_kind: 'fijo' | 'porcentaje' | 'tirada'
  amount: number
  pct: number
  dice: string | null
  dice_unit: number
  items: { item_id: string; qty: number }[]
  service: string
  frequency: 'transaccion' | 'sesion' | 'dia' | 'semana' | 'mes'
  payer: string | null
  receiver: string | null
}
export type MovimientoNegocio = { id: string; business_id: string; kind: 'venta' | 'cobro' | 'ajuste' | 'cierre'; amount: number; commission: number; note: string; member_id: string | null; period_id: string | null; created_at: string }
export type CierreNegocio = {
  period_id: string
  days: number
  roll: number | null
  roll_total: number | null
  sales: number
  sales_count: number
  commission: number
  sellers: { member_id: string; amount: number }[]
  maintenance: number
  maintenance_factor: number
  extra: number
  extra_dice: string | null
  charges: { label: string; amount: number; payer: string | null; receiver: string | null; service: string; items: { item_id: string; qty: number }[] }[]
  income: number
  net: number
  split: { member_id: string; share_pct: number; amount: number }[]
}
