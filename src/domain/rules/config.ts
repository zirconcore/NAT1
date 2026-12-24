import { z } from 'zod'

const clave = z.string().regex(/^[a-z][a-z0-9_]*$/, 'Usa minúsculas, números y guion bajo')
const nombre = z.string().trim().min(1, 'Escribe un nombre').max(40, 'Máximo 40 caracteres')
const entero = z.number().int()
const tramo = z.object({ from: entero.min(1), to: entero.min(1), bonus: entero })
const abreviatura = z.string().trim().min(1, 'Escribe una abreviatura').max(4, 'Máximo 4 letras')
const secundaria = z.object({ key: clave, name: nombre, abbr: abreviatura })
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Usa un color como #a1b2c3')
export const TIPOS_CATEGORIA = ['equipable', 'consumible', 'documento', 'comun'] as const

export const templateConfigSchema = z
  .object({
    version: z.literal(2),
    /** Colores con nombre de la mesa (objetivo 11). */
    palette: z.array(z.object({ key: clave, name: nombre, hex })).min(1),
    levels: z.object({ min: entero.min(1), max: entero.min(1).max(100) }),
    xp: z.discriminatedUnion('mode', [
      z.object({ mode: z.literal('linear'), perLevel: entero.positive() }),
      z.object({
        mode: z.literal('incremental'),
        thresholds: z.record(z.string().regex(/^\d+$/), entero.nonnegative()),
      }),
    ]),
    primaryStats: z
      .array(z.object({ key: clave, name: nombre, abbr: abreviatura }))
      .min(1)
      .max(12),
    pointsTotal: entero.positive(),
    creationRange: z.object({ min: entero.min(1), max: entero.max(99) }),
    modifier: z.discriminatedUnion('preset', [
      z.object({ preset: z.literal('dnd') }),
      z.object({
        preset: z.literal('custom'),
        ranges: z.array(z.object({ from: entero, to: entero, mod: entero })).min(1),
      }),
    ]),
    proficiency: z.discriminatedUnion('mode', [
      z.object({ mode: z.literal('auto_threshold'), threshold: entero, byLevel: z.array(tramo).min(1) }),
      z.object({ mode: z.literal('by_choice'), byLevel: z.array(tramo).min(1) }),
    ]),
    secondaryStats: z.discriminatedUnion('enabled', [
      z.object({ enabled: z.literal(false) }),
      z.object({ enabled: z.literal(true), map: z.record(clave, z.tuple([secundaria, secundaria])) }),
    ]),
    armorClass: z.array(
      z.object({
        key: clave,
        name: nombre,
        base: z.union([entero, z.literal('d20')]),
        stats: z.array(clave),
        addProficiency: z.boolean(),
      }),
    ),
    resources: z
      .array(
        z.object({
          key: clave,
          name: nombre,
          base: entero.nonnegative(),
          spentLabel: nombre,
          /** Clave de un color de la paleta. */
          color: clave,
        }),
      )
      .min(1),
    tiers: z
      .array(
        z.object({
          key: clave,
          name: z.string().trim().min(1).max(20),
          color: hex,
        }),
      )
      .min(1),
    equipmentSlots: z
      .array(
        z.object({
          key: clave,
          name: nombre,
          icon: z.string().min(1),
          /** Logo propio subido por el máster (mesa-assets); si falta se usa el ícono. */
          logo: z.string().max(200).optional(),
          allowsModifiers: z.boolean(),
        }),
      )
      .min(1),
    itemCategories: z.array(z.object({ key: clave, name: nombre, kind: z.enum(TIPOS_CATEGORIA) })).min(1),
    conditions: z.array(
      z.object({
        key: clave,
        name: nombre,
        description: z.string().max(300),
        color: hex,
        /** Daño (negativo) o curación por turno del afectado. */
        perTurn: z.object({ resource: clave, amount: entero.min(-999).max(999) }).optional(),
      }),
    ),
    /** Denominaciones de la moneda; value = cuántas unidades mínimas vale (la mínima vale 1). */
    currency: z.array(z.object({ key: clave, name: nombre, abbr: abreviatura, value: entero.positive() })).min(1).max(8),
    secondarySkills: z.discriminatedUnion('mode', [
      z.object({ mode: z.literal('free') }),
      z.object({
        mode: z.literal('predefined'),
        list: z.array(z.object({ key: clave, name: nombre, stat: clave })).min(1),
      }),
    ]),
    modules: z.object({
      chest: z.boolean(),
      missions: z.boolean(),
      weaknesses: z.boolean(),
      /** Solo de mesas viejas: los negocios ya no se configuran aquí (objetivo 14). */
      business: z
        .discriminatedUnion('enabled', [
          z.object({ enabled: z.literal(false) }),
          z.object({ enabled: z.literal(true), feePercent: z.number().min(0).max(100), feeName: nombre }),
        ])
        .optional(),
      skillImprovement: z.discriminatedUnion('enabled', [
        z.object({ enabled: z.literal(false) }),
        z.object({ enabled: z.literal(true), twentiesNeeded: entero.positive() }),
      ]),
    }),
    weightUnit: z.enum(['kg', 'lb']),
  })
  .superRefine((c, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })

    if (c.levels.min > c.levels.max) issue(['levels'], 'El nivel mínimo no puede ser mayor que el máximo')
    if (c.creationRange.min > c.creationRange.max) issue(['creationRange'], 'El mínimo no puede ser mayor que el máximo')

    const primarias = new Set(c.primaryStats.map((s) => s.key))
    const vistas = new Set<string>()
    const registrar = (key: string, path: (string | number)[]) => {
      if (vistas.has(key)) issue(path, `La clave "${key}" está repetida`)
      vistas.add(key)
    }
    c.primaryStats.forEach((s, i) => registrar(s.key, ['primaryStats', i, 'key']))

    if (c.secondaryStats.enabled) {
      const map = c.secondaryStats.map
      for (const p of c.primaryStats) {
        if (!map[p.key]) issue(['secondaryStats', 'map', p.key], `Faltan las 2 secundarias de ${p.name}`)
      }
      for (const [k, par] of Object.entries(map)) {
        if (!primarias.has(k)) issue(['secondaryStats', 'map', k], `"${k}" no es una estadística principal`)
        par.forEach((s, i) => registrar(s.key, ['secondaryStats', 'map', k, i, 'key']))
      }
    }

    c.armorClass.forEach((a, i) =>
      a.stats.forEach((s, j) => {
        if (!primarias.has(s)) issue(['armorClass', i, 'stats', j], `"${s}" no es una estadística principal`)
      }),
    )

    if (c.xp.mode === 'incremental') {
      let anterior = 0
      for (let n = c.levels.min + 1; n <= c.levels.max; n++) {
        const v = c.xp.thresholds[String(n)]
        if (v === undefined) {
          issue(['xp', 'thresholds', String(n)], `Falta la XP del nivel ${n}`)
          continue
        }
        if (v <= anterior) {
          issue(['xp', 'thresholds', String(n)], `La XP del nivel ${n} debe ser mayor que la del nivel ${n - 1}`)
        }
        anterior = v
      }
    }

    for (let n = c.levels.min; n <= c.levels.max; n++) {
      const cubren = c.proficiency.byLevel.filter((t) => t.from <= n && n <= t.to).length
      if (cubren === 0) issue(['proficiency', 'byLevel'], `Ningún tramo de competencia cubre el nivel ${n}`)
      if (cubren > 1) issue(['proficiency', 'byLevel'], `Varios tramos de competencia cubren el nivel ${n}`)
    }

    if (c.secondarySkills.mode === 'predefined') {
      c.secondarySkills.list.forEach((h, i) => {
        if (!primarias.has(h.stat)) {
          issue(['secondarySkills', 'list', i, 'stat'], `"${h.stat}" no es una estadística principal`)
        }
      })
    }

    if (c.modifier.preset === 'custom') {
      const rangos = [...c.modifier.ranges].sort((a, b) => a.from - b.from)
      rangos.forEach((r, i) => {
        if (r.from > r.to) issue(['modifier', 'ranges'], `El rango ${r.from}–${r.to} está al revés`)
        const siguiente = rangos[i + 1]
        if (siguiente && siguiente.from <= r.to) {
          issue(['modifier', 'ranges'], `Los rangos ${r.from}–${r.to} y ${siguiente.from}–${siguiente.to} se cruzan`)
        }
      })
    }

    const unicas = (lista: readonly { key: string }[], campo: string) => {
      const usadas = new Set<string>()
      lista.forEach((x, i) => {
        if (usadas.has(x.key)) issue([campo, i, 'key'], `La clave "${x.key}" está repetida`)
        usadas.add(x.key)
      })
    }
    unicas(c.armorClass, 'armorClass')
    unicas(c.resources, 'resources')
    unicas(c.tiers, 'tiers')
    unicas(c.equipmentSlots, 'equipmentSlots')
    if (c.secondarySkills.mode === 'predefined') unicas(c.secondarySkills.list, 'secondarySkills')
    unicas(c.palette, 'palette')
    unicas(c.itemCategories, 'itemCategories')
    unicas(c.conditions, 'conditions')
    unicas(c.currency, 'currency')

    const colores = new Set(c.palette.map((x) => x.key))
    c.resources.forEach((r, i) => {
      if (!colores.has(r.color)) issue(['resources', i, 'color'], `Elige un color de la paleta para ${r.name}`)
    })
    const recursos = new Set(c.resources.map((r) => r.key))
    c.conditions.forEach((e, i) => {
      if (e.perTurn && !recursos.has(e.perTurn.resource)) issue(['conditions', i, 'perTurn', 'resource'], `${e.name}: ese recurso no existe`)
    })
    if (!c.currency.some((m) => m.value === 1)) issue(['currency'], 'Una denominación debe valer 1 (la más pequeña)')
    const valores = c.currency.map((m) => m.value)
    if (new Set(valores).size !== valores.length) issue(['currency'], 'Dos denominaciones no pueden valer lo mismo')
  })

export type TemplateConfig = z.infer<typeof templateConfigSchema>
export type ErrorConfig = { path: string; message: string }

export function parseTemplateConfig(
  input: unknown,
): { ok: true; config: TemplateConfig } | { ok: false; errors: ErrorConfig[] } {
  const r = templateConfigSchema.safeParse(migrarConfig(input))
  if (r.success) return { ok: true, config: r.data }
  return {
    ok: false,
    errors: r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
  }
}

// ── Versión 1 → 2 (espejo de app_meta.config_v2 en 0008_config_v2.sql) ─────────

type Sec1 = { key: string; name: string; abbr?: string }
/** Forma de la configuración antes de las modificaciones (presets y borradores viejos). */
export type ConfigV1 = Omit<TemplateConfig, 'version' | 'palette' | 'secondaryStats' | 'resources' | 'itemCategories' | 'conditions' | 'currency'> & {
  version: 1
  secondaryStats: { enabled: false } | { enabled: true; map: Record<string, [Sec1, Sec1]> }
  resources: { key: string; name: string; base: number; spentLabel: string; color: string }[]
  palette?: TemplateConfig['palette']
  itemCategories?: TemplateConfig['itemCategories']
  conditions?: TemplateConfig['conditions']
  currency?: TemplateConfig['currency']
}

export const PALETA_BASE: TemplateConfig['palette'] = [
  { key: 'rojo', name: 'Rojo', hex: '#ef6f6a' },
  { key: 'azul', name: 'Azul', hex: '#5fa8f0' },
  { key: 'verde', name: 'Verde', hex: '#5cc9a7' },
  { key: 'amarillo', name: 'Amarillo', hex: '#e6b450' },
  { key: 'morado', name: 'Morado', hex: '#c08cf0' },
]
const COLOR_V1: Record<string, string> = { vida: 'rojo', mana: 'azul', cordura: 'morado', otro: 'lima' }
const LIMA = { key: 'lima', name: 'Lima', hex: '#a8cf5a' }

export const CATEGORIAS_BASE: TemplateConfig['itemCategories'] = [
  { key: 'arma', name: 'Arma', kind: 'equipable' },
  { key: 'armadura', name: 'Armadura', kind: 'equipable' },
  { key: 'escudo', name: 'Escudo', kind: 'equipable' },
  { key: 'ropa', name: 'Ropa', kind: 'equipable' },
  { key: 'accesorio', name: 'Accesorio', kind: 'equipable' },
  { key: 'pocion', name: 'Poción', kind: 'consumible' },
  { key: 'pergamino', name: 'Pergamino', kind: 'consumible' },
  { key: 'libro', name: 'Libro', kind: 'documento' },
  { key: 'grimorio', name: 'Grimorio', kind: 'documento' },
  { key: 'mapa', name: 'Mapa', kind: 'documento' },
  { key: 'herramienta', name: 'Herramienta', kind: 'comun' },
  { key: 'municion', name: 'Munición', kind: 'consumible' },
  { key: 'comida', name: 'Comida y bebida', kind: 'consumible' },
  { key: 'material', name: 'Material', kind: 'comun' },
  { key: 'llave', name: 'Llave', kind: 'comun' },
  { key: 'objeto_magico', name: 'Objeto mágico', kind: 'equipable' },
  { key: 'tesoro', name: 'Tesoro', kind: 'comun' },
  { key: 'otro', name: 'Otro', kind: 'comun' },
]

export const MONEDA_BASE: TemplateConfig['currency'] = [
  { key: 'oro', name: 'Oro', abbr: 'o', value: 100 },
  { key: 'plata', name: 'Plata', abbr: 'p', value: 10 },
  { key: 'cobre', name: 'Cobre', abbr: 'c', value: 1 },
]

/** Los 10 estados por defecto; el daño por turno va al recurso de vida, si la mesa tiene uno. */
export function estadosBase(vida: string | null): TemplateConfig['conditions'] {
  const dano = (amount: number) => (vida ? { perTurn: { resource: vida, amount } } : {})
  return [
    { key: 'envenenado', name: 'Envenenado', description: 'Pierde vida al empezar cada uno de sus turnos.', color: '#7cc36b', ...dano(-2) },
    { key: 'aturdido', name: 'Aturdido', description: 'No puede actuar en su turno.', color: '#e6b450' },
    { key: 'cegado', name: 'Cegado', description: 'No ve: falla lo que dependa de la vista.', color: '#9a948f' },
    { key: 'asustado', name: 'Asustado', description: 'No puede acercarse a lo que lo asusta.', color: '#c08cf0' },
    { key: 'paralizado', name: 'Paralizado', description: 'No puede moverse ni actuar.', color: '#62c6dc' },
    { key: 'dormido', name: 'Dormido', description: 'Inconsciente hasta que lo despierten o reciba daño.', color: '#6fb3f2' },
    { key: 'sangrando', name: 'Sangrando', description: 'Pierde vida al empezar cada uno de sus turnos.', color: '#ef6f6a', ...dano(-1) },
    { key: 'quemado', name: 'Quemado', description: 'Pierde vida al empezar cada uno de sus turnos.', color: '#f08a5d', ...dano(-2) },
    { key: 'congelado', name: 'Congelado', description: 'Se mueve a la mitad y no puede reaccionar.', color: '#98c9f6' },
    { key: 'encantado', name: 'Encantado', description: 'Trata a quien lo encantó como a un aliado.', color: '#f07fa8' },
  ]
}

/** Abreviatura automática: las 3 primeras letras sin tildes (Estamina → EST). */
export function abreviar(nombre: string): string {
  return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'EST'
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Lleva una configuración de la versión 1 a la 2: abreviaturas en las secundarias, paleta con
 * nombre (cada recurso conserva su color), categorías, estados y moneda por defecto. Lo que no
 * es un objeto v1 se devuelve tal cual para que la validación lo rechace.
 */
export function migrarConfig(input: unknown): unknown {
  if (!esObjeto(input) || input.version !== 1) return input
  const c = input as unknown as ConfigV1
  const paleta = [...(c.palette ?? PALETA_BASE)]
  const resources = c.resources.map((r) => {
    const color = COLOR_V1[r.color] ?? r.color
    if (color === 'lima' && !paleta.some((p) => p.key === 'lima')) paleta.push(LIMA)
    return { ...r, color }
  })
  for (const t of c.tiers) {
    if (!paleta.some((p) => p.hex.toLowerCase() === t.color.toLowerCase())) {
      const usadas = new Set(paleta.map((p) => p.key))
      let key = `tier_${t.key}`
      for (let n = 2; usadas.has(key); n++) key = `tier_${t.key}_${n}`
      paleta.push({ key, name: t.name.slice(0, 40), hex: t.color.toLowerCase() })
    }
  }
  const secondaryStats: TemplateConfig['secondaryStats'] = c.secondaryStats.enabled
    ? {
        enabled: true,
        map: Object.fromEntries(
          Object.entries(c.secondaryStats.map).map(([k, par]) => [k, par.map((s) => ({ ...s, abbr: s.abbr ?? abreviar(s.name) })) as [Sec1 & { abbr: string }, Sec1 & { abbr: string }]]),
        ),
      }
    : { enabled: false }
  const vida = resources.find((r) => r.key === 'vida' || r.color === 'rojo')?.key ?? null
  return {
    ...c,
    version: 2,
    palette: paleta,
    secondaryStats,
    resources,
    itemCategories: c.itemCategories ?? CATEGORIAS_BASE,
    conditions: c.conditions ?? estadosBase(vida),
    currency: c.currency ?? MONEDA_BASE,
  } satisfies TemplateConfig
}

/** Para presets escritos en la forma v1. */
export const desdeV1 = (c: ConfigV1): TemplateConfig => migrarConfig(c) as TemplateConfig

/** Hex de un color de la paleta (gris si no existe). */
export function hexDe(config: Pick<TemplateConfig, 'palette'>, key: string): string {
  return config.palette.find((p) => p.key === key)?.hex ?? '#b3aaa3'
}
