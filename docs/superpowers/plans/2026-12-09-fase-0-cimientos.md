# Fase 0 · Cimientos — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar listo el proyecto Grimorio con el motor de reglas validado contra el Excel, los presets Reminiscencia y DnD 5e, la capa de datos local (PGlite con RLS igual a producción), el tema Forja con sus componentes base y una hoja de ejemplo que se ve bien en celular, tablet y escritorio.

**Architecture:** SPA en React + Vite. La matemática de la hoja vive en `src/domain/rules`, en funciones puras de TypeScript sin React ni Supabase. Los datos pasan por una interfaz `Db`, y en esta fase se implementa el adaptador local: PGlite ejecuta las mismas migraciones SQL que Supabase sobre un esquema `auth` simulado, así que RLS se prueba de verdad. La UI usa Tailwind v4 con los tokens del tema Forja.

**Tech Stack:** Node 26 LTS (mínimo 22.12), pnpm 12 (u 11), React 19.3, Vite 8.4, TypeScript 7.0, Vitest 5.1 (jsdom para componentes y node para la base), Zod 4.6, Tailwind CSS 4.3, React Router 8.5, PGlite 0.6, Playwright 1.65 con @axe-core/playwright, oxlint, @fontsource (Literata Variable y Nunito).

**Spec:** `docs/superpowers/specs/2026-12-09-plataforma-rol-design.md` (§3 arquitectura, §8 plantillas, §9 motor, §11 UI, §14 pruebas, §16 fases).

## Global Constraints

- Todo comando se ejecuta desde la raíz del repo (`/home/claude/grimorio`).
- Gestor de paquetes: **pnpm**. Nunca npm ni yarn para instalar.
- TypeScript con `strict: true` y `noUncheckedIndexedAccess: true`; nada de `any` explícito.
- `src/domain/**` no importa React, Supabase ni nada de `src/data` ni de `src/ui`.
- Los textos visibles van en español, con tuteo, mayúscula solo al inicio, sin "Error:" ni mensajes crudos. Los números grandes se formatean con punto de miles (`17.750`). El signo negativo es `−` (U+2212).
- Colores exactos del tema Forja (spec §11.1): `#151315` fondo, `#1d1a1d` superficie, `#241f24` activo, `#2f2a2f` borde, `#2a252a` pista, `#f0ebe6` texto, `#c4bcb5` texto suave, `#b3aaa3` texto apagado. Paleta de estadísticas en orden: brasa `#f08a5d`/`#f6a983`, jade `#5cc9a7`/`#86dcc0`, ámbar `#e6b450`/`#f0cb7e`, cielo `#6fb3f2`/`#98c9f6`, violeta `#b394f0`/`#c9b2f5`, rosa `#f07fa8`/`#f5a3c1`, lima `#a8cf5a`/`#c3e08a`, cian `#62c6dc`/`#86d6e4`.
- Tipografía: Literata Variable para títulos y números grandes, Nunito para el resto; `tabular-nums` en cifras.
- Accesibilidad WCAG 2.2 AA: texto ≥ 4,5:1, componentes ≥ 3:1, zonas táctiles ≥ 44 px, foco visible `#f0ebe6` de 2 px, controles reales (`<button>`, `<a href>`).
- Las migraciones SQL viven en `supabase/migrations/` y deben correr igual en PGlite y en Supabase: extensiones en el esquema `extensions`, funciones con `set search_path = ''`.
- El adaptador local (PGlite) nunca se importa de forma estática desde el código de la app en producción.
- Commits pequeños, en español, con prefijo convencional (`feat:`, `test:`, `chore:`, `docs:`).

## Mapa de archivos

```
package.json · pnpm-lock.yaml · vite.config.ts · playwright.config.ts · index.html
tsconfig.json · tsconfig.app.json · tsconfig.node.json · .gitignore · README.md
public/favicon.svg
.github/workflows/ci.yml
supabase/migrations/20261210000001_base.sql      esquema base: extensiones, updated_at, is_aal2, profiles + RLS
src/main.tsx                                      arranque
src/index.css                                     Tailwind + tokens Forja + fuentes
src/test/setup.ts                                 jest-dom para Vitest
src/app/router.tsx                                rutas
src/app/routes/Inicio.tsx                         portada provisional
src/app/routes/DemoHoja.tsx                       hoja de ejemplo (motor + componentes)
src/domain/rules/config.ts                        TemplateConfig: esquema Zod + validaciones cruzadas
src/domain/rules/levels.ts                        nivel y progreso por XP
src/domain/rules/modifiers.ts                     bonificador y competencia
src/domain/rules/sheet.ts                         calcularHoja → HojaCalculada
src/domain/rules/format.ts                        formato de bonos, AC y números
src/domain/rules/validation.ts                    validarPuntos
src/domain/rules/inventario.ts                    peso total y negocio
src/domain/rules/index.ts                         reexporta lo público
src/domain/rules/__fixtures__/config-minima.ts    configuración mínima para pruebas
src/domain/presets/{reminiscencia,dnd5e,index}.ts presets
src/domain/fixtures/personajes.ts                 Sebastián del Excel y el de la demo
src/data/db.ts                                    interfaz Db, Claims, Change, DbError
src/data/local/sql.ts                             constructor de SQL seguro
src/data/local/auth-stub.sql                      imitación mínima de Supabase para PGlite
src/data/local/migrations.ts                      carga supabase/migrations/*.sql
src/data/local/pglite-db.ts                       createLocalBackend
src/ui/contrast.ts · src/ui/tokens.ts             contraste y tokens en TS
src/ui/{Icon,Button,SectionPanel,StatCard,ResourceBar}.tsx
e2e/demo.spec.ts                                  hoja de ejemplo en 3 tamaños + axe
```

Cada archivo `*.ts(x)` de `src` tiene su prueba al lado (`*.test.ts(x)`).

---

### Task 1: Crear el proyecto

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `.gitignore`, `public/favicon.svg`, `src/main.tsx`, `src/index.css`, `src/test/setup.ts`, `src/app/routes/Inicio.tsx`, `src/app/routes/Inicio.test.tsx`

**Interfaces:**
- Produces: scripts `pnpm dev | build | preview | lint | typecheck | test | test:watch | e2e`; alias `@/` → `src/`; componente `Inicio` (exportado con nombre).

- [ ] **Step 1: Generar la plantilla de Vite en una carpeta temporal y moverla a la raíz**

```bash
pnpm create vite@latest .scaffold --template react-ts --no-interactive
cp -r .scaffold/. .
rm -rf .scaffold src/assets src/App.css src/App.tsx src/index.css public/*
```

- [ ] **Step 2: Instalar dependencias**

```bash
pnpm install
pnpm add zod react-router @electric-sql/pglite @fontsource-variable/literata @fontsource/nunito
pnpm add -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event tailwindcss @tailwindcss/vite @playwright/test @axe-core/playwright
```

- [ ] **Step 3: Dejar `package.json` con nombre y scripts**

En `package.json`, cambia `"name"` a `"grimorio"` y reemplaza el bloque `"scripts"` por:

```json
"scripts": {
  "dev": "vite",
  "build": "tsc -b && vite build",
  "preview": "vite preview",
  "lint": "oxlint src e2e",
  "typecheck": "tsc -b",
  "test": "vitest run",
  "test:watch": "vitest",
  "e2e": "playwright test"
}
```

- [ ] **Step 4: Configurar Vite, Vitest y el alias**

`vite.config.ts`:

```ts
/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
```

`src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest'
```

- [ ] **Step 5: Endurecer TypeScript**

En `tsconfig.app.json`, dentro de `compilerOptions`, agrega estas claves y deja `"types": ["vite/client", "node"]`:

```json
"strict": true,
"noUncheckedIndexedAccess": true,
"paths": { "@/*": ["./src/*"] },
```

En `tsconfig.node.json`, deja `"include": ["vite.config.ts", "playwright.config.ts", "e2e"]` y `"lib": ["ES2023", "DOM"]` (el e2e usa `document` y `window` dentro de `page.evaluate`).

- [ ] **Step 6: HTML base, favicon y `.gitignore`**

`index.html`:

```html
<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#151315" />
    <title>Grimorio</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`public/favicon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#151315"/><path d="M16 4 26.4 10v12L16 28 5.6 22V10Z" fill="none" stroke="#f08a5d" stroke-width="2" stroke-linejoin="round"/><path d="M16 10.5l5 8.5H11Z" fill="none" stroke="#f0cb7e" stroke-width="1.6" stroke-linejoin="round"/></svg>
```

Agrega al final de `.gitignore`:

```
test-results/
playwright-report/
e2e/__screens__/
```

- [ ] **Step 7: Escribir la prueba de la portada (falla)**

`src/app/routes/Inicio.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { expect, test } from 'vitest'
import { Inicio } from './Inicio'

test('la portada presenta Grimorio y enlaza a la hoja de ejemplo', () => {
  const router = createMemoryRouter([{ path: '/', element: <Inicio /> }])
  render(<RouterProvider router={router} />)
  expect(screen.getByRole('heading', { level: 1, name: 'Grimorio' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ver la hoja de ejemplo' })).toHaveAttribute('href', '/demo/hoja')
})
```

- [ ] **Step 8: Correr la prueba y verla fallar**

Run: `pnpm test src/app/routes/Inicio.test.tsx`
Expected: FAIL, no se resuelve `./Inicio`.

- [ ] **Step 9: Implementar la portada, el arranque y un CSS mínimo**

`src/app/routes/Inicio.tsx`:

```tsx
import { Link } from 'react-router'

export function Inicio() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="m-0 font-display text-4xl font-bold">Grimorio</h1>
      <p className="m-0 text-text-muted">Gestiona tus mesas de rol, tus personajes y tus reglas en un solo lugar.</p>
      <Link to="/demo/hoja" className="inline-flex min-h-11 w-fit items-center rounded-control bg-brasa-ink px-4 font-bold text-bg">
        Ver la hoja de ejemplo
      </Link>
    </main>
  )
}
```

`src/main.tsx` (provisional, la Task 12 lo cambia por el router):

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { Inicio } from './app/routes/Inicio'
import './index.css'

const router = createBrowserRouter([{ path: '/', element: <Inicio /> }])

const raiz = document.getElementById('root')
if (!raiz) throw new Error('Falta el elemento #root')
createRoot(raiz).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
```

`src/index.css` (provisional, la Task 10 lo completa):

```css
@import "tailwindcss";
```

- [ ] **Step 10: Verificar prueba, tipos, lint y build**

Run: `pnpm test && pnpm typecheck && pnpm lint && pnpm build`
Expected: 1 prueba pasa, sin errores de tipos ni de lint, y el build termina con `✓ built`.

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "chore: proyecto Vite + React + TS con Vitest, Tailwind y alias @"
```

---

### Task 2: Esquema de configuración de plantilla

**Files:**
- Create: `src/domain/rules/config.ts`, `src/domain/rules/__fixtures__/config-minima.ts`
- Test: `src/domain/rules/config.test.ts`

**Interfaces:**
- Produces:
  - `templateConfigSchema` (Zod)
  - `type TemplateConfig`
  - `type ErrorConfig = { path: string; message: string }`
  - `parseTemplateConfig(input: unknown): { ok: true; config: TemplateConfig } | { ok: false; errors: ErrorConfig[] }`
  - `configMinima(): TemplateConfig` (solo para pruebas)

- [ ] **Step 1: Crear la configuración mínima de pruebas**

`src/domain/rules/__fixtures__/config-minima.ts`:

```ts
import type { TemplateConfig } from '../config'

/** Plantilla pequeña y válida (niveles 1–3, 2 principales) para pruebas unitarias. */
export function configMinima(): TemplateConfig {
  return {
    version: 1,
    levels: { min: 1, max: 3 },
    xp: { mode: 'incremental', thresholds: { '2': 100, '3': 300 } },
    primaryStats: [
      { key: 'fuerza', name: 'Fuerza', abbr: 'FUE' },
      { key: 'mente', name: 'Mente', abbr: 'MEN' },
    ],
    pointsTotal: 20,
    creationRange: { min: 1, max: 20 },
    modifier: { preset: 'dnd' },
    proficiency: { mode: 'auto_threshold', threshold: 14, byLevel: [{ from: 1, to: 3, bonus: 2 }] },
    secondaryStats: {
      enabled: true,
      map: {
        fuerza: [{ key: 'aguante', name: 'Aguante' }, { key: 'potencia', name: 'Potencia' }],
        mente: [{ key: 'memoria', name: 'Memoria' }, { key: 'astucia', name: 'Astucia' }],
      },
    },
    armorClass: [{ key: 'bloqueo', name: 'Bloqueo', base: 10, stats: ['fuerza'], addProficiency: false }],
    resources: [{ key: 'vida', name: 'Vida', base: 20, spentLabel: 'Daño sufrido', color: 'vida' }],
    tiers: [{ key: 'a', name: 'A', color: '#c9b2f5' }],
    equipmentSlots: [{ key: 'arma', name: 'Arma', icon: 'arma', allowsModifiers: true }],
    secondarySkills: { mode: 'free' },
    modules: {
      chest: true,
      missions: true,
      weaknesses: true,
      business: { enabled: false },
      skillImprovement: { enabled: false },
    },
    weightUnit: 'kg',
  }
}
```

- [ ] **Step 2: Escribir las pruebas (fallan)**

`src/domain/rules/config.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { configMinima } from './__fixtures__/config-minima'
import { parseTemplateConfig } from './config'

const mensajes = (input: unknown) => {
  const r = parseTemplateConfig(input)
  return r.ok ? [] : r.errors.map((e) => e.message)
}

describe('parseTemplateConfig', () => {
  test('acepta una configuración válida', () => {
    const r = parseTemplateConfig(configMinima())
    expect(r.ok).toBe(true)
  })

  test('rechaza una versión desconocida', () => {
    expect(parseTemplateConfig({ ...configMinima(), version: 2 }).ok).toBe(false)
  })

  test('exige 2 secundarias para cada principal', () => {
    const c = configMinima()
    if (!c.secondaryStats.enabled) throw new Error('fixture')
    delete c.secondaryStats.map.mente
    expect(mensajes(c)).toContain('Faltan las 2 secundarias de Mente')
  })

  test('el armor class solo usa estadísticas principales', () => {
    const c = configMinima()
    c.armorClass[0]!.stats = ['magia']
    expect(mensajes(c)).toContain('"magia" no es una estadística principal')
  })

  test('la XP incremental debe existir y crecer en cada nivel', () => {
    const faltante = configMinima()
    faltante.xp = { mode: 'incremental', thresholds: { '2': 100 } }
    expect(mensajes(faltante)).toContain('Falta la XP del nivel 3')

    const plana = configMinima()
    plana.xp = { mode: 'incremental', thresholds: { '2': 100, '3': 100 } }
    expect(mensajes(plana)).toContain('La XP del nivel 3 debe ser mayor que la del nivel 2')
  })

  test('los tramos de competencia cubren cada nivel una sola vez', () => {
    const hueco = configMinima()
    hueco.proficiency = { mode: 'auto_threshold', threshold: 14, byLevel: [{ from: 1, to: 2, bonus: 2 }] }
    expect(mensajes(hueco)).toContain('Ningún tramo de competencia cubre el nivel 3')

    const cruce = configMinima()
    cruce.proficiency = {
      mode: 'by_choice',
      byLevel: [{ from: 1, to: 2, bonus: 2 }, { from: 2, to: 3, bonus: 3 }],
    }
    expect(mensajes(cruce)).toContain('Varios tramos de competencia cubren el nivel 2')
  })

  test('no permite claves de estadística repetidas', () => {
    const c = configMinima()
    if (!c.secondaryStats.enabled) throw new Error('fixture')
    c.secondaryStats.map.fuerza = [{ key: 'fuerza', name: 'Otra' }, { key: 'potencia', name: 'Potencia' }]
    expect(mensajes(c)).toContain('La clave "fuerza" está repetida')
  })

  test('los rangos de bonificador personalizados no se cruzan', () => {
    const c = configMinima()
    c.modifier = { preset: 'custom', ranges: [{ from: 1, to: 10, mod: 0 }, { from: 8, to: 20, mod: 2 }] }
    expect(mensajes(c)).toContain('Los rangos 1–10 y 8–20 se cruzan')
  })

  test('cada error trae la ruta del campo', () => {
    const c = configMinima()
    c.armorClass[0]!.stats = ['magia']
    const r = parseTemplateConfig(c)
    expect(r.ok ? [] : r.errors.map((e) => e.path)).toContain('armorClass.0.stats.0')
  })
})
```

- [ ] **Step 3: Correr y ver fallar**

Run: `pnpm test src/domain/rules/config.test.ts`
Expected: FAIL, no se resuelve `./config`.

- [ ] **Step 4: Implementar `config.ts`**

`src/domain/rules/config.ts`:

```ts
import { z } from 'zod'

const clave = z.string().regex(/^[a-z][a-z0-9_]*$/, 'Usa minúsculas, números y guion bajo')
const nombre = z.string().trim().min(1, 'Escribe un nombre').max(40, 'Máximo 40 caracteres')
const entero = z.number().int()
const tramo = z.object({ from: entero.min(1), to: entero.min(1), bonus: entero })
const secundaria = z.object({ key: clave, name: nombre })

export const templateConfigSchema = z
  .object({
    version: z.literal(1),
    levels: z.object({ min: entero.min(1), max: entero.min(1).max(100) }),
    xp: z.discriminatedUnion('mode', [
      z.object({ mode: z.literal('linear'), perLevel: entero.positive() }),
      z.object({
        mode: z.literal('incremental'),
        thresholds: z.record(z.string().regex(/^\d+$/), entero.nonnegative()),
      }),
    ]),
    primaryStats: z
      .array(z.object({ key: clave, name: nombre, abbr: z.string().trim().min(1).max(4) }))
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
          color: z.enum(['vida', 'mana', 'cordura', 'otro']),
        }),
      )
      .min(1),
    tiers: z
      .array(
        z.object({
          key: clave,
          name: z.string().trim().min(1).max(20),
          color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Usa un color como #a1b2c3'),
        }),
      )
      .min(1),
    equipmentSlots: z
      .array(z.object({ key: clave, name: nombre, icon: z.string().min(1), allowsModifiers: z.boolean() }))
      .min(1),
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
      business: z.discriminatedUnion('enabled', [
        z.object({ enabled: z.literal(false) }),
        z.object({ enabled: z.literal(true), feePercent: z.number().min(0).max(100), feeName: nombre }),
      ]),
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
  })

export type TemplateConfig = z.infer<typeof templateConfigSchema>
export type ErrorConfig = { path: string; message: string }

export function parseTemplateConfig(
  input: unknown,
): { ok: true; config: TemplateConfig } | { ok: false; errors: ErrorConfig[] } {
  const r = templateConfigSchema.safeParse(input)
  if (r.success) return { ok: true, config: r.data }
  return {
    ok: false,
    errors: r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
  }
}
```

- [ ] **Step 5: Correr y ver pasar**

Run: `pnpm test src/domain/rules/config.test.ts`
Expected: PASS (9 pruebas). Si Zod rechaza `z.discriminatedUnion('enabled', …)` con literales booleanos, cambia esas dos uniones por `z.union([...])` con los mismos objetos y vuelve a correr.

- [ ] **Step 6: Commit**

```bash
git add src/domain/rules
git commit -m "feat: esquema de configuración de plantilla con validaciones cruzadas"
```

---

### Task 3: Presets Reminiscencia y DnD 5e

**Files:**
- Create: `src/domain/presets/reminiscencia.ts`, `src/domain/presets/dnd5e.ts`, `src/domain/presets/index.ts`
- Test: `src/domain/presets/presets.test.ts`

**Interfaces:**
- Consumes: `TemplateConfig`, `parseTemplateConfig` (Task 2).
- Produces: `reminiscencia: TemplateConfig`, `dnd5e: TemplateConfig`, `PRESETS: Record<PresetId, { nombre: string; descripcion: string; config: TemplateConfig }>`, `type PresetId = 'reminiscencia' | 'dnd5e'`.
  - Claves de las principales de Reminiscencia: `fuerza, destreza, constitucion, inteligencia, sabiduria, apariencia`.
  - Claves de las secundarias: `estamina, musculatura, balance, punteria, resistencia, salud, conocimiento, logica, voluntad, intuicion, carisma, verborrea`.
  - AC: `bloqueo, esquivar, ataque`. Recursos: `vida, mana, cordura`.
  - Ranuras: `hombrera_izq, casco, hombrera_der, mano_izq, pechera, mano_der, anillo_izq, grebas, anillo_der, arma_principal, botas, arma_secundaria, amuleto_izq, mochila, amuleto_der`.

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/domain/presets/presets.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { parseTemplateConfig } from '../rules/config'
import { dnd5e } from './dnd5e'
import { PRESETS } from './index'
import { reminiscencia } from './reminiscencia'

describe('presets', () => {
  test.each(Object.entries(PRESETS))('%s es una configuración válida', (_id, preset) => {
    const r = parseTemplateConfig(preset.config)
    expect(r.ok ? [] : r.errors).toEqual([])
  })

  test('Reminiscencia copia la tabla de XP del Excel', () => {
    expect(reminiscencia.xp).toEqual({
      mode: 'incremental',
      thresholds: {
        '2': 900, '3': 2700, '4': 6500, '5': 14000, '6': 23000, '7': 34000, '8': 48000, '9': 64000,
        '10': 85000, '11': 101000, '12': 122000, '13': 137000, '14': 157000, '15': 177000,
        '16': 202000, '17': 232000, '18': 262000, '19': 302000, '20': 342000,
      },
    })
  })

  test('Reminiscencia tiene 6 principales que suman 72 y 12 secundarias', () => {
    expect(reminiscencia.primaryStats.map((s) => s.abbr)).toEqual(['FUE', 'DES', 'CON', 'INT', 'SAB', 'APA'])
    expect(reminiscencia.pointsTotal).toBe(72)
    expect(reminiscencia.secondaryStats.enabled && Object.values(reminiscencia.secondaryStats.map).flat()).toHaveLength(12)
  })

  test('Reminiscencia tiene 15 ranuras y la mochila no da bonos', () => {
    expect(reminiscencia.equipmentSlots).toHaveLength(15)
    expect(reminiscencia.equipmentSlots.find((s) => s.key === 'mochila')?.allowsModifiers).toBe(false)
  })

  test('Reminiscencia activa negocio al 30 % y la mejora a los 10 veintes', () => {
    expect(reminiscencia.modules.business).toEqual({ enabled: true, feePercent: 30, feeName: 'Susurradores' })
    expect(reminiscencia.modules.skillImprovement).toEqual({ enabled: true, twentiesNeeded: 10 })
  })

  test('DnD 5e trae 18 habilidades y 6 salvaciones, sin secundarias de puntos', () => {
    expect(dnd5e.secondaryStats.enabled).toBe(false)
    expect(dnd5e.secondarySkills.mode === 'predefined' && dnd5e.secondarySkills.list).toHaveLength(24)
    expect(dnd5e.xp.mode === 'incremental' && dnd5e.xp.thresholds['20']).toBe(355000)
    expect(dnd5e.creationRange).toEqual({ min: 8, max: 15 })
  })
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/domain/presets`
Expected: FAIL, no se resuelven los módulos.

- [ ] **Step 3: Implementar Reminiscencia**

`src/domain/presets/reminiscencia.ts`:

```ts
import type { TemplateConfig } from '../rules/config'

/** Plantilla extraída de docs/reference/PLANTILLA_HOJA_DE_PERSONAJE.xlsx (spec §8.1). */
export const reminiscencia: TemplateConfig = {
  version: 1,
  levels: { min: 1, max: 20 },
  xp: {
    mode: 'incremental',
    thresholds: {
      '2': 900, '3': 2700, '4': 6500, '5': 14000, '6': 23000, '7': 34000, '8': 48000, '9': 64000,
      '10': 85000, '11': 101000, '12': 122000, '13': 137000, '14': 157000, '15': 177000,
      '16': 202000, '17': 232000, '18': 262000, '19': 302000, '20': 342000,
    },
  },
  primaryStats: [
    { key: 'fuerza', name: 'Fuerza', abbr: 'FUE' },
    { key: 'destreza', name: 'Destreza', abbr: 'DES' },
    { key: 'constitucion', name: 'Constitución', abbr: 'CON' },
    { key: 'inteligencia', name: 'Inteligencia', abbr: 'INT' },
    { key: 'sabiduria', name: 'Sabiduría', abbr: 'SAB' },
    { key: 'apariencia', name: 'Apariencia', abbr: 'APA' },
  ],
  pointsTotal: 72,
  creationRange: { min: 1, max: 30 },
  modifier: { preset: 'dnd' },
  proficiency: {
    mode: 'auto_threshold',
    threshold: 14,
    byLevel: [
      { from: 1, to: 4, bonus: 2 },
      { from: 5, to: 8, bonus: 4 },
      { from: 9, to: 12, bonus: 6 },
      { from: 13, to: 16, bonus: 8 },
      { from: 17, to: 20, bonus: 10 },
    ],
  },
  secondaryStats: {
    enabled: true,
    map: {
      fuerza: [{ key: 'estamina', name: 'Estamina' }, { key: 'musculatura', name: 'Musculatura' }],
      destreza: [{ key: 'balance', name: 'Balance' }, { key: 'punteria', name: 'Puntería' }],
      constitucion: [{ key: 'resistencia', name: 'Resistencia' }, { key: 'salud', name: 'Salud' }],
      inteligencia: [{ key: 'conocimiento', name: 'Conocimiento' }, { key: 'logica', name: 'Lógica' }],
      sabiduria: [{ key: 'voluntad', name: 'Fuerza de voluntad' }, { key: 'intuicion', name: 'Intuición' }],
      apariencia: [{ key: 'carisma', name: 'Carisma' }, { key: 'verborrea', name: 'Verborrea' }],
    },
  },
  armorClass: [
    { key: 'bloqueo', name: 'Bloqueo', base: 10, stats: ['constitucion'], addProficiency: false },
    { key: 'esquivar', name: 'Esquivar', base: 10, stats: ['destreza'], addProficiency: false },
    { key: 'ataque', name: 'Ataque', base: 'd20', stats: ['fuerza', 'destreza'], addProficiency: false },
  ],
  resources: [
    { key: 'vida', name: 'Vida', base: 20, spentLabel: 'Daño sufrido', color: 'vida' },
    { key: 'mana', name: 'Maná', base: 20, spentLabel: 'Usado', color: 'mana' },
    { key: 'cordura', name: 'Cordura', base: 20, spentLabel: 'Perdida', color: 'cordura' },
  ],
  tiers: [
    { key: 'ss', name: 'SS', color: '#f0cb7e' },
    { key: 's', name: 'S', color: '#f49a96' },
    { key: 'a', name: 'A', color: '#c9b2f5' },
    { key: 'b', name: 'B', color: '#98c9f6' },
    { key: 'c', name: 'C', color: '#86dcc0' },
    { key: 'd', name: 'D', color: '#e2b98c' },
    { key: 'e', name: 'E', color: '#b3aaa3' },
  ],
  equipmentSlots: [
    { key: 'hombrera_izq', name: 'Hombrera izquierda', icon: 'hombrera', allowsModifiers: true },
    { key: 'casco', name: 'Casco', icon: 'casco', allowsModifiers: true },
    { key: 'hombrera_der', name: 'Hombrera derecha', icon: 'hombrera', allowsModifiers: true },
    { key: 'mano_izq', name: 'Mano izquierda', icon: 'mano', allowsModifiers: true },
    { key: 'pechera', name: 'Pechera', icon: 'pechera', allowsModifiers: true },
    { key: 'mano_der', name: 'Mano derecha', icon: 'mano', allowsModifiers: true },
    { key: 'anillo_izq', name: 'Anillo izquierdo', icon: 'anillo', allowsModifiers: true },
    { key: 'grebas', name: 'Grebas', icon: 'grebas', allowsModifiers: true },
    { key: 'anillo_der', name: 'Anillo derecho', icon: 'anillo', allowsModifiers: true },
    { key: 'arma_principal', name: 'Arma principal', icon: 'arma', allowsModifiers: true },
    { key: 'botas', name: 'Botas', icon: 'botas', allowsModifiers: true },
    { key: 'arma_secundaria', name: 'Arma secundaria', icon: 'daga', allowsModifiers: true },
    { key: 'amuleto_izq', name: 'Amuleto izquierdo', icon: 'amuleto', allowsModifiers: true },
    { key: 'mochila', name: 'Mochila', icon: 'mochila', allowsModifiers: false },
    { key: 'amuleto_der', name: 'Amuleto derecho', icon: 'amuleto', allowsModifiers: true },
  ],
  secondarySkills: { mode: 'free' },
  modules: {
    chest: true,
    missions: true,
    weaknesses: true,
    business: { enabled: true, feePercent: 30, feeName: 'Susurradores' },
    skillImprovement: { enabled: true, twentiesNeeded: 10 },
  },
  weightUnit: 'kg',
}
```

- [ ] **Step 4: Implementar DnD 5e**

`src/domain/presets/dnd5e.ts`:

```ts
import type { TemplateConfig } from '../rules/config'

const habilidad = (key: string, name: string, stat: string) => ({ key, name, stat })

/** D&D 5.ª edición con contenido del SRD 5.1 (CC-BY-4.0); la atribución va en /creditos (spec §8.2). */
export const dnd5e: TemplateConfig = {
  version: 1,
  levels: { min: 1, max: 20 },
  xp: {
    mode: 'incremental',
    thresholds: {
      '2': 300, '3': 900, '4': 2700, '5': 6500, '6': 14000, '7': 23000, '8': 34000, '9': 48000,
      '10': 64000, '11': 85000, '12': 100000, '13': 120000, '14': 140000, '15': 165000,
      '16': 195000, '17': 225000, '18': 265000, '19': 305000, '20': 355000,
    },
  },
  primaryStats: [
    { key: 'fuerza', name: 'Fuerza', abbr: 'FUE' },
    { key: 'destreza', name: 'Destreza', abbr: 'DES' },
    { key: 'constitucion', name: 'Constitución', abbr: 'CON' },
    { key: 'inteligencia', name: 'Inteligencia', abbr: 'INT' },
    { key: 'sabiduria', name: 'Sabiduría', abbr: 'SAB' },
    { key: 'carisma', name: 'Carisma', abbr: 'CAR' },
  ],
  pointsTotal: 72,
  creationRange: { min: 8, max: 15 },
  modifier: { preset: 'dnd' },
  proficiency: {
    mode: 'by_choice',
    byLevel: [
      { from: 1, to: 4, bonus: 2 },
      { from: 5, to: 8, bonus: 3 },
      { from: 9, to: 12, bonus: 4 },
      { from: 13, to: 16, bonus: 5 },
      { from: 17, to: 20, bonus: 6 },
    ],
  },
  secondaryStats: { enabled: false },
  armorClass: [
    { key: 'ca', name: 'Clase de armadura', base: 10, stats: ['destreza'], addProficiency: false },
    { key: 'ataque_cac', name: 'Ataque cuerpo a cuerpo', base: 'd20', stats: ['fuerza'], addProficiency: true },
    { key: 'ataque_distancia', name: 'Ataque a distancia', base: 'd20', stats: ['destreza'], addProficiency: true },
  ],
  resources: [{ key: 'vida', name: 'Vida', base: 10, spentLabel: 'Daño sufrido', color: 'vida' }],
  tiers: [
    { key: 'artefacto', name: 'Artefacto', color: '#f0cb7e' },
    { key: 'legendario', name: 'Legendario', color: '#f6a983' },
    { key: 'muy_raro', name: 'Muy raro', color: '#c9b2f5' },
    { key: 'raro', name: 'Raro', color: '#98c9f6' },
    { key: 'poco_comun', name: 'Poco común', color: '#86dcc0' },
    { key: 'comun', name: 'Común', color: '#b3aaa3' },
  ],
  equipmentSlots: [
    { key: 'cabeza', name: 'Cabeza', icon: 'casco', allowsModifiers: true },
    { key: 'cuello', name: 'Cuello', icon: 'amuleto', allowsModifiers: true },
    { key: 'capa', name: 'Capa', icon: 'capa', allowsModifiers: true },
    { key: 'armadura', name: 'Armadura', icon: 'pechera', allowsModifiers: true },
    { key: 'manos', name: 'Manos', icon: 'mano', allowsModifiers: true },
    { key: 'anillo_1', name: 'Anillo 1', icon: 'anillo', allowsModifiers: true },
    { key: 'anillo_2', name: 'Anillo 2', icon: 'anillo', allowsModifiers: true },
    { key: 'cinturon', name: 'Cinturón', icon: 'cinturon', allowsModifiers: true },
    { key: 'pies', name: 'Pies', icon: 'botas', allowsModifiers: true },
    { key: 'mano_principal', name: 'Mano principal', icon: 'arma', allowsModifiers: true },
    { key: 'mano_secundaria', name: 'Mano secundaria', icon: 'escudo', allowsModifiers: true },
  ],
  secondarySkills: {
    mode: 'predefined',
    list: [
      habilidad('acrobacias', 'Acrobacias', 'destreza'),
      habilidad('arcanos', 'Arcanos', 'inteligencia'),
      habilidad('atletismo', 'Atletismo', 'fuerza'),
      habilidad('engano', 'Engaño', 'carisma'),
      habilidad('historia', 'Historia', 'inteligencia'),
      habilidad('interpretacion', 'Interpretación', 'carisma'),
      habilidad('intimidacion', 'Intimidación', 'carisma'),
      habilidad('investigacion', 'Investigación', 'inteligencia'),
      habilidad('juego_de_manos', 'Juego de manos', 'destreza'),
      habilidad('medicina', 'Medicina', 'sabiduria'),
      habilidad('naturaleza', 'Naturaleza', 'inteligencia'),
      habilidad('percepcion', 'Percepción', 'sabiduria'),
      habilidad('perspicacia', 'Perspicacia', 'sabiduria'),
      habilidad('persuasion', 'Persuasión', 'carisma'),
      habilidad('religion', 'Religión', 'inteligencia'),
      habilidad('sigilo', 'Sigilo', 'destreza'),
      habilidad('supervivencia', 'Supervivencia', 'sabiduria'),
      habilidad('trato_con_animales', 'Trato con animales', 'sabiduria'),
      habilidad('salvacion_fuerza', 'Salvación de Fuerza', 'fuerza'),
      habilidad('salvacion_destreza', 'Salvación de Destreza', 'destreza'),
      habilidad('salvacion_constitucion', 'Salvación de Constitución', 'constitucion'),
      habilidad('salvacion_inteligencia', 'Salvación de Inteligencia', 'inteligencia'),
      habilidad('salvacion_sabiduria', 'Salvación de Sabiduría', 'sabiduria'),
      habilidad('salvacion_carisma', 'Salvación de Carisma', 'carisma'),
    ],
  },
  modules: {
    chest: true,
    missions: true,
    weaknesses: true,
    business: { enabled: false },
    skillImprovement: { enabled: false },
  },
  weightUnit: 'kg',
}
```

- [ ] **Step 5: Implementar el índice de presets**

`src/domain/presets/index.ts`:

```ts
import type { TemplateConfig } from '../rules/config'
import { dnd5e } from './dnd5e'
import { reminiscencia } from './reminiscencia'

export type PresetId = 'reminiscencia' | 'dnd5e'

export const PRESETS: Record<PresetId, { nombre: string; descripcion: string; config: TemplateConfig }> = {
  reminiscencia: {
    nombre: 'Reminiscencia',
    descripcion: 'La plantilla de tu Excel: 6 principales, 12 secundarias, cordura y negocio.',
    config: reminiscencia,
  },
  dnd5e: {
    nombre: 'DnD clásico',
    descripcion: 'Fiel a la 5.ª edición (SRD 5.1): 6 características, competencias y la tabla de XP oficial.',
    config: dnd5e,
  },
}

export { dnd5e, reminiscencia }
```

- [ ] **Step 6: Correr y ver pasar**

Run: `pnpm test src/domain/presets`
Expected: PASS (7 pruebas).

- [ ] **Step 7: Commit**

```bash
git add src/domain/presets
git commit -m "feat: presets Reminiscencia (del Excel) y DnD 5e (SRD)"
```

---

### Task 4: Niveles y experiencia

**Files:**
- Create: `src/domain/rules/levels.ts`
- Test: `src/domain/rules/levels.test.ts`

**Interfaces:**
- Consumes: `TemplateConfig` (Task 2), `reminiscencia` (Task 3), `configMinima` (Task 2).
- Produces:
  - `xpParaNivel(config: TemplateConfig, nivel: number): number`: XP total acumulada para alcanzar el nivel; 0 en el nivel mínimo.
  - `nivelPorXp(config: TemplateConfig, xp: number): number`
  - `type ProgresoNivel = { nivel: number; xp: number; desde: number; hasta: number | null; faltan: number | null; fraccion: number }`
  - `progresoNivel(config: TemplateConfig, xp: number): ProgresoNivel`

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/domain/rules/levels.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { reminiscencia } from '../presets/reminiscencia'
import { configMinima } from './__fixtures__/config-minima'
import { nivelPorXp, progresoNivel, xpParaNivel } from './levels'

describe('niveles con XP incremental (Excel)', () => {
  test.each([
    [0, 1], [899, 1], [900, 2], [2699, 2], [2700, 3], [17750, 5], [22999, 5],
    [23000, 6], [341999, 19], [342000, 20], [999999, 20],
  ])('%i de XP es nivel %i', (xp, nivel) => {
    expect(nivelPorXp(reminiscencia, xp)).toBe(nivel)
  })

  test('la XP para cada nivel es acumulada', () => {
    expect(xpParaNivel(reminiscencia, 1)).toBe(0)
    expect(xpParaNivel(reminiscencia, 5)).toBe(14000)
    expect(xpParaNivel(reminiscencia, 20)).toBe(342000)
  })

  test('el progreso de Sebastián (17.750 XP)', () => {
    const p = progresoNivel(reminiscencia, 17750)
    expect(p).toMatchObject({ nivel: 5, desde: 14000, hasta: 23000, faltan: 5250 })
    expect(p.fraccion).toBeCloseTo(0.4167, 3)
  })

  test('en el nivel máximo no hay siguiente nivel', () => {
    expect(progresoNivel(reminiscencia, 400000)).toMatchObject({ nivel: 20, hasta: null, faltan: null, fraccion: 1 })
  })
})

describe('niveles con XP lineal', () => {
  const lineal = { ...configMinima(), xp: { mode: 'linear' as const, perLevel: 1000 } }

  test('cada nivel cuesta lo mismo', () => {
    expect(xpParaNivel(lineal, 3)).toBe(2000)
    expect(nivelPorXp(lineal, 999)).toBe(1)
    expect(nivelPorXp(lineal, 2500)).toBe(3)
    expect(nivelPorXp(lineal, 99999)).toBe(3)
  })
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/domain/rules/levels.test.ts`
Expected: FAIL, no se resuelve `./levels`.

- [ ] **Step 3: Implementar**

`src/domain/rules/levels.ts`:

```ts
import type { TemplateConfig } from './config'

/** XP total acumulada para alcanzar `nivel` (spec §9.1). */
export function xpParaNivel(config: TemplateConfig, nivel: number): number {
  const { min, max } = config.levels
  const n = Math.min(Math.max(nivel, min), max)
  if (n === min) return 0
  if (config.xp.mode === 'linear') return (n - min) * config.xp.perLevel
  const v = config.xp.thresholds[String(n)]
  if (v === undefined) throw new Error(`La plantilla no define la XP del nivel ${n}`)
  return v
}

export function nivelPorXp(config: TemplateConfig, xp: number): number {
  for (let n = config.levels.max; n > config.levels.min; n--) {
    if (xp >= xpParaNivel(config, n)) return n
  }
  return config.levels.min
}

export type ProgresoNivel = {
  nivel: number
  xp: number
  desde: number
  hasta: number | null
  faltan: number | null
  fraccion: number
}

export function progresoNivel(config: TemplateConfig, xp: number): ProgresoNivel {
  const nivel = nivelPorXp(config, xp)
  const desde = xpParaNivel(config, nivel)
  if (nivel >= config.levels.max) return { nivel, xp, desde, hasta: null, faltan: null, fraccion: 1 }
  const hasta = xpParaNivel(config, nivel + 1)
  return { nivel, xp, desde, hasta, faltan: hasta - xp, fraccion: (xp - desde) / (hasta - desde) }
}
```

- [ ] **Step 4: Correr y ver pasar**

Run: `pnpm test src/domain/rules/levels.test.ts`
Expected: PASS (15 pruebas).

- [ ] **Step 5: Commit**

```bash
git add src/domain/rules/levels.ts src/domain/rules/levels.test.ts
git commit -m "feat: nivel y progreso por XP acumulada"
```

---

### Task 5: Bonificador y competencia

**Files:**
- Create: `src/domain/rules/modifiers.ts`
- Test: `src/domain/rules/modifiers.test.ts`

**Interfaces:**
- Consumes: `TemplateConfig`, `configMinima`, `reminiscencia`, `dnd5e`.
- Produces:
  - `bonificador(config: TemplateConfig, puntos: number): number`
  - `competencia(config: TemplateConfig, nivel: number): number`
  - `aplicaCompetencia(config: TemplateConfig, base: number): boolean`: true solo en modo `auto_threshold` con base ≥ umbral.

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/domain/rules/modifiers.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { configMinima } from './__fixtures__/config-minima'
import { aplicaCompetencia, bonificador, competencia } from './modifiers'

describe('bonificador estilo D&D (columna H del Excel)', () => {
  test.each([
    [1, -5], [2, -4], [3, -4], [4, -3], [5, -3], [6, -2], [7, -2], [8, -1], [9, -1], [10, 0], [11, 0],
    [12, 1], [13, 1], [14, 2], [15, 2], [16, 3], [17, 3], [18, 4], [19, 4], [20, 5], [21, 5], [22, 6],
    [23, 6], [24, 7], [25, 7], [26, 8], [27, 8], [28, 9], [29, 9], [30, 10], [31, 10], [40, 10],
  ])('%i puntos dan %i', (puntos, mod) => {
    expect(bonificador(reminiscencia, puntos)).toBe(mod)
  })
})

describe('bonificador con rangos personalizados', () => {
  const c = {
    ...configMinima(),
    modifier: {
      preset: 'custom' as const,
      ranges: [{ from: 1, to: 5, mod: -2 }, { from: 6, to: 10, mod: 0 }, { from: 11, to: 20, mod: 3 }],
    },
  }
  test.each([[0, -2], [3, -2], [8, 0], [15, 3], [25, 3]])('%i puntos dan %i', (puntos, mod) => {
    expect(bonificador(c, puntos)).toBe(mod)
  })
})

describe('competencia por nivel', () => {
  test.each([[1, 2], [4, 2], [5, 4], [8, 4], [9, 6], [12, 6], [13, 8], [16, 8], [17, 10], [20, 10]])(
    'Reminiscencia nivel %i da +%i',
    (nivel, bono) => expect(competencia(reminiscencia, nivel)).toBe(bono),
  )
  test.each([[1, 2], [5, 3], [9, 4], [13, 5], [17, 6]])('5e nivel %i da +%i', (nivel, bono) =>
    expect(competencia(dnd5e, nivel)).toBe(bono),
  )
})

describe('cuándo aplica la competencia a una estadística', () => {
  test('Reminiscencia: desde base 14', () => {
    expect(aplicaCompetencia(reminiscencia, 13)).toBe(false)
    expect(aplicaCompetencia(reminiscencia, 14)).toBe(true)
  })
  test('5e: nunca a las características, solo a lo marcado', () => {
    expect(aplicaCompetencia(dnd5e, 18)).toBe(false)
  })
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/domain/rules/modifiers.test.ts`
Expected: FAIL, no se resuelve `./modifiers`.

- [ ] **Step 3: Implementar**

`src/domain/rules/modifiers.ts`:

```ts
import type { TemplateConfig } from './config'

/** Bonificador según los puntos base. Preset D&D = clamp(floor((p − 10) / 2), −5, +10), igual que el Excel. */
export function bonificador(config: TemplateConfig, puntos: number): number {
  if (config.modifier.preset === 'dnd') return Math.min(10, Math.max(-5, Math.floor((puntos - 10) / 2)))
  const rangos = [...config.modifier.ranges].sort((a, b) => a.from - b.from)
  const exacto = rangos.find((r) => r.from <= puntos && puntos <= r.to)
  if (exacto) return exacto.mod
  const primero = rangos[0]
  const ultimo = rangos[rangos.length - 1]
  if (!primero || !ultimo) return 0
  if (puntos < primero.from) return primero.mod
  if (puntos > ultimo.to) return ultimo.mod
  const debajo = [...rangos].reverse().find((r) => r.to < puntos)
  return debajo ? debajo.mod : primero.mod
}

export function competencia(config: TemplateConfig, nivel: number): number {
  return config.proficiency.byLevel.find((t) => t.from <= nivel && nivel <= t.to)?.bonus ?? 0
}

export function aplicaCompetencia(config: TemplateConfig, base: number): boolean {
  return config.proficiency.mode === 'auto_threshold' && base >= config.proficiency.threshold
}
```

- [ ] **Step 4: Correr y ver pasar**

Run: `pnpm test src/domain/rules/modifiers.test.ts`
Expected: PASS (55 pruebas).

- [ ] **Step 5: Commit**

```bash
git add src/domain/rules/modifiers.ts src/domain/rules/modifiers.test.ts
git commit -m "feat: bonificador y competencia según la plantilla"
```

---

### Task 6: Hoja calculada

**Files:**
- Create: `src/domain/rules/sheet.ts`, `src/domain/rules/format.ts`, `src/domain/fixtures/personajes.ts`
- Test: `src/domain/rules/sheet.test.ts`, `src/domain/rules/format.test.ts`

**Interfaces:**
- Consumes: `progresoNivel`, `ProgresoNivel` (Task 4); `bonificador`, `competencia`, `aplicaCompetencia` (Task 5); presets (Task 3).
- Produces:
  - `type Modificador = { target: string; value: number }`. Objetivos posibles: `stat:<clave>`, `ac:<clave>`, `resource:<clave>`, `skill2:<clave>`.
  - `type ItemEquipado = { slot: string; modifiers: readonly Modificador[] }`
  - `type HabilidadSecundariaEstado = { key: string | null; name: string; stat: string | null; proficient: boolean; extraBonus: number }`
  - `type EstadoPersonaje = { xp: number; base: Readonly<Record<string, number>>; equipados: readonly ItemEquipado[]; buffs: Readonly<Record<string, number>>; gastos: Readonly<Record<string, number>>; maximos: Readonly<Record<string, number>>; habilidadesSecundarias: readonly HabilidadSecundariaEstado[] }`
  - `type LineaEstadistica = { key; name; base; bonificador; competencia; equipo; buff; sumaAlDado }` (todos `number` salvo `key` y `name`)
  - `type LineaPrincipal = LineaEstadistica & { abbr: string; indice: number; secundarias: LineaEstadistica[] }`
  - `type ValorAC = { key: string; name: string; esTirada: boolean; total: number }`
  - `type RecursoCalculado = { key: string; name: string; color: 'vida' | 'mana' | 'cordura' | 'otro'; spentLabel: string; max: number; gastado: number; actual: number }`
  - `type HabilidadSecundariaCalculada = { key: string | null; name: string; stat: string | null; proficient: boolean; total: number }`
  - `type HojaCalculada = { progreso: ProgresoNivel; competencia: number; principales: LineaPrincipal[]; ac: ValorAC[]; recursos: RecursoCalculado[]; habilidadesSecundarias: HabilidadSecundariaCalculada[] }`
  - `calcularHoja(config: TemplateConfig, pj: EstadoPersonaje): HojaCalculada`
  - `formatoBono(n: number): string` (`+3`, `+0`, `−1`), `formatoAC(v: { esTirada: boolean; total: number }): string` (`12`, `d20 + 9`, `d20 − 1`), `formatoNumero(n: number): string` (`17.750`)
  - Fixtures: `sebastianExcel: EstadoPersonaje`, `sebastianDemo: EstadoPersonaje`, `equipoDemo: { nombre: string; tier: string; ranura: string; efecto: string }[]`

- [ ] **Step 1: Crear los personajes de prueba**

`src/domain/fixtures/personajes.ts`:

```ts
import type { EstadoPersonaje } from '../rules/sheet'

const claves = [
  'fuerza', 'destreza', 'constitucion', 'inteligencia', 'sabiduria', 'apariencia',
  'estamina', 'musculatura', 'balance', 'punteria', 'resistencia', 'salud',
  'conocimiento', 'logica', 'voluntad', 'intuicion', 'carisma', 'verborrea',
] as const

/** El personaje de ejemplo del Excel: todo en 12, 17.750 de XP, nada equipado (spec §9.2). */
export const sebastianExcel: EstadoPersonaje = {
  xp: 17750,
  base: Object.fromEntries(claves.map((k) => [k, 12])),
  equipados: [],
  buffs: {},
  gastos: {},
  maximos: {},
  habilidadesSecundarias: [],
}

/** El Sebastián de los mockups: 72 / 144 válidos, espada (+2 FUE) y pechera (+1 Bloqueo). */
export const sebastianDemo: EstadoPersonaje = {
  xp: 17750,
  base: {
    fuerza: 12, destreza: 14, constitucion: 12, inteligencia: 10, sabiduria: 12, apariencia: 12,
    estamina: 12, musculatura: 12, balance: 14, punteria: 14, resistencia: 10, salud: 14,
    conocimiento: 12, logica: 8, voluntad: 13, intuicion: 11, carisma: 14, verborrea: 10,
  },
  equipados: [
    { slot: 'arma_principal', modifiers: [{ target: 'stat:fuerza', value: 2 }] },
    { slot: 'pechera', modifiers: [{ target: 'ac:bloqueo', value: 1 }] },
  ],
  buffs: {},
  gastos: { vida: 6, mana: 8, cordura: 2 },
  maximos: {},
  habilidadesSecundarias: [],
}

export const equipoDemo = [
  { nombre: 'Espada de hueso', tier: 'b', ranura: 'Arma principal', efecto: '+2 FUE' },
  { nombre: 'Pechera de cuero', tier: 'c', ranura: 'Pechera', efecto: '+1 Bloqueo' },
]
```

- [ ] **Step 2: Escribir las pruebas de la hoja (fallan)**

`src/domain/rules/sheet.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { sebastianDemo, sebastianExcel } from '../fixtures/personajes'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { formatoAC } from './format'
import { calcularHoja, type EstadoPersonaje } from './sheet'

const con = (cambios: Partial<EstadoPersonaje>): EstadoPersonaje => ({ ...sebastianExcel, ...cambios })
const principal = (h: ReturnType<typeof calcularHoja>, key: string) => h.principales.find((p) => p.key === key)!
const ac = (h: ReturnType<typeof calcularHoja>, key: string) => h.ac.find((a) => a.key === key)!

describe('caso de referencia del Excel (spec §9.2)', () => {
  const h = calcularHoja(reminiscencia, sebastianExcel)

  test('nivel 5 y competencia +4', () => {
    expect(h.progreso.nivel).toBe(5)
    expect(h.competencia).toBe(4)
  })

  test('las 18 estadísticas dan +1 y ninguna recibe competencia', () => {
    const lineas = h.principales.flatMap((p) => [p, ...p.secundarias])
    expect(lineas).toHaveLength(18)
    for (const l of lineas) {
      expect(l).toMatchObject({ base: 12, bonificador: 1, competencia: 0, equipo: 0, buff: 0, sumaAlDado: 1 })
    }
  })

  test('Bloqueo 11, Esquivar 11 y Ataque d20 + 2', () => {
    expect(ac(h, 'bloqueo').total).toBe(11)
    expect(ac(h, 'esquivar').total).toBe(11)
    expect(formatoAC(ac(h, 'ataque'))).toBe('d20 + 2')
  })

  test('vida, maná y cordura en 20 / 20', () => {
    expect(h.recursos.map((r) => [r.key, r.actual, r.max])).toEqual([
      ['vida', 20, 20], ['mana', 20, 20], ['cordura', 20, 20],
    ])
  })
})

describe('reglas adicionales', () => {
  test('Destreza 14 en nivel 5 suma la competencia: +2 + 4 = 6', () => {
    const h = calcularHoja(reminiscencia, con({ base: { ...sebastianExcel.base, destreza: 14 } }))
    expect(principal(h, 'destreza')).toMatchObject({ bonificador: 2, competencia: 4, sumaAlDado: 6 })
    expect(ac(h, 'esquivar').total).toBe(16)
  })

  test('un ítem equipado suma a la estadística y a lo que depende de ella', () => {
    const h = calcularHoja(reminiscencia, con({ equipados: [{ slot: 'arma_principal', modifiers: [{ target: 'stat:fuerza', value: 2 }] }] }))
    expect(principal(h, 'fuerza')).toMatchObject({ equipo: 2, sumaAlDado: 3 })
    expect(formatoAC(ac(h, 'ataque'))).toBe('d20 + 4')
  })

  test('la mochila no da bonos aunque el ítem traiga modificadores', () => {
    const h = calcularHoja(reminiscencia, con({ equipados: [{ slot: 'mochila', modifiers: [{ target: 'stat:fuerza', value: 5 }] }] }))
    expect(principal(h, 'fuerza').sumaAlDado).toBe(1)
  })

  test('el máximo de un recurso usa el ajuste del máster más los ítems', () => {
    const h = calcularHoja(reminiscencia, con({
      maximos: { vida: 25 },
      equipados: [{ slot: 'pechera', modifiers: [{ target: 'resource:vida', value: 5 }] }],
      gastos: { vida: 7 },
    }))
    expect(h.recursos[0]).toMatchObject({ key: 'vida', max: 30, gastado: 7, actual: 23 })
  })

  test('los buffs suman a estadísticas y a la armor class', () => {
    const h = calcularHoja(reminiscencia, con({ buffs: { 'stat:fuerza': 1, 'ac:esquivar': 2 } }))
    expect(principal(h, 'fuerza')).toMatchObject({ buff: 1, sumaAlDado: 2 })
    expect(ac(h, 'esquivar').total).toBe(13)
  })

  test('5e: competencia solo en lo marcado y en los ataques', () => {
    const h = calcularHoja(dnd5e, {
      xp: 0,
      base: { fuerza: 15, destreza: 10, constitucion: 10, inteligencia: 10, sabiduria: 10, carisma: 10 },
      equipados: [],
      buffs: {},
      gastos: {},
      maximos: {},
      habilidadesSecundarias: [
        { key: 'atletismo', name: 'Atletismo', stat: 'fuerza', proficient: true, extraBonus: 0 },
        { key: 'salvacion_fuerza', name: 'Salvación de Fuerza', stat: 'fuerza', proficient: false, extraBonus: 0 },
      ],
    })
    expect(principal(h, 'fuerza')).toMatchObject({ bonificador: 2, competencia: 0, sumaAlDado: 2 })
    expect(h.habilidadesSecundarias.map((x) => x.total)).toEqual([4, 2])
    expect(ac(h, 'ca').total).toBe(10)
    expect(formatoAC(ac(h, 'ataque_cac'))).toBe('d20 + 4')
  })

  test('una habilidad secundaria libre usa solo su bono extra', () => {
    const h = calcularHoja(reminiscencia, con({
      habilidadesSecundarias: [{ key: null, name: 'Herrería', stat: null, proficient: false, extraBonus: 2 }],
    }))
    expect(h.habilidadesSecundarias[0]).toMatchObject({ name: 'Herrería', total: 2 })
  })
})

describe('el Sebastián de los mockups', () => {
  const h = calcularHoja(reminiscencia, sebastianDemo)

  test('coincide con lo que muestra el diseño Forja', () => {
    expect(h.principales.map((p) => [p.abbr, p.sumaAlDado])).toEqual([
      ['FUE', 3], ['DES', 6], ['CON', 1], ['INT', 0], ['SAB', 1], ['APA', 1],
    ])
    expect(principal(h, 'inteligencia').secundarias.map((s) => s.sumaAlDado)).toEqual([1, -1])
    expect(h.ac.map(formatoAC)).toEqual(['12', '16', 'd20 + 9'])
    expect(h.recursos.map((r) => `${r.actual} / ${r.max}`)).toEqual(['14 / 20', '12 / 20', '18 / 20'])
  })
})
```

`src/domain/rules/format.test.ts`:

```ts
import { expect, test } from 'vitest'
import { formatoAC, formatoBono, formatoNumero } from './format'

test('formatoBono usa signo y el menos tipográfico', () => {
  expect([3, 0, -1].map(formatoBono)).toEqual(['+3', '+0', '−1'])
})

test('formatoAC distingue tiradas de valores fijos', () => {
  expect(formatoAC({ esTirada: false, total: 12 })).toBe('12')
  expect(formatoAC({ esTirada: true, total: 9 })).toBe('d20 + 9')
  expect(formatoAC({ esTirada: true, total: -1 })).toBe('d20 − 1')
})

test('formatoNumero agrupa miles con punto', () => {
  expect(formatoNumero(17750)).toBe('17.750')
  expect(formatoNumero(5250)).toBe('5.250')
  expect(formatoNumero(342000)).toBe('342.000')
})
```

- [ ] **Step 3: Correr y ver fallar**

Run: `pnpm test src/domain/rules/sheet.test.ts src/domain/rules/format.test.ts`
Expected: FAIL, no se resuelven `./sheet` ni `./format`.

- [ ] **Step 4: Implementar `format.ts`**

`src/domain/rules/format.ts`:

```ts
const MENOS = '−'

export function formatoBono(n: number): string {
  return n >= 0 ? `+${n}` : `${MENOS}${Math.abs(n)}`
}

export function formatoAC(v: { esTirada: boolean; total: number }): string {
  if (!v.esTirada) return String(v.total)
  return `d20 ${v.total >= 0 ? '+' : MENOS} ${Math.abs(v.total)}`
}

const miles = new Intl.NumberFormat('es-CO', { useGrouping: 'always', maximumFractionDigits: 2 })

export function formatoNumero(n: number): string {
  return miles.format(n)
}
```

- [ ] **Step 5: Implementar `sheet.ts`**

`src/domain/rules/sheet.ts`:

```ts
import type { TemplateConfig } from './config'
import { progresoNivel, type ProgresoNivel } from './levels'
import { aplicaCompetencia, bonificador, competencia } from './modifiers'

export type Modificador = { target: string; value: number }
export type ItemEquipado = { slot: string; modifiers: readonly Modificador[] }
export type HabilidadSecundariaEstado = {
  key: string | null
  name: string
  stat: string | null
  proficient: boolean
  extraBonus: number
}
export type EstadoPersonaje = {
  xp: number
  base: Readonly<Record<string, number>>
  equipados: readonly ItemEquipado[]
  buffs: Readonly<Record<string, number>>
  gastos: Readonly<Record<string, number>>
  maximos: Readonly<Record<string, number>>
  habilidadesSecundarias: readonly HabilidadSecundariaEstado[]
}

export type LineaEstadistica = {
  key: string
  name: string
  base: number
  bonificador: number
  competencia: number
  equipo: number
  buff: number
  sumaAlDado: number
}
export type LineaPrincipal = LineaEstadistica & { abbr: string; indice: number; secundarias: LineaEstadistica[] }
export type ValorAC = { key: string; name: string; esTirada: boolean; total: number }
export type RecursoCalculado = {
  key: string
  name: string
  color: 'vida' | 'mana' | 'cordura' | 'otro'
  spentLabel: string
  max: number
  gastado: number
  actual: number
}
export type HabilidadSecundariaCalculada = {
  key: string | null
  name: string
  stat: string | null
  proficient: boolean
  total: number
}
export type HojaCalculada = {
  progreso: ProgresoNivel
  competencia: number
  principales: LineaPrincipal[]
  ac: ValorAC[]
  recursos: RecursoCalculado[]
  habilidadesSecundarias: HabilidadSecundariaCalculada[]
}

/** Calcula la hoja a partir de los datos de entrada (spec §9.1). Pura y determinista. */
export function calcularHoja(config: TemplateConfig, pj: EstadoPersonaje): HojaCalculada {
  const progreso = progresoNivel(config, pj.xp)
  const prof = competencia(config, progreso.nivel)
  const ranurasConBono = new Set(config.equipmentSlots.filter((s) => s.allowsModifiers).map((s) => s.key))
  const modificadores = pj.equipados.filter((i) => ranurasConBono.has(i.slot)).flatMap((i) => i.modifiers)
  const equipo = (target: string) => modificadores.filter((m) => m.target === target).reduce((t, m) => t + m.value, 0)
  const buff = (target: string) => pj.buffs[target] ?? 0

  const linea = (key: string, name: string): LineaEstadistica => {
    const base = pj.base[key] ?? 0
    const b = bonificador(config, base)
    const c = aplicaCompetencia(config, base) ? prof : 0
    const e = equipo(`stat:${key}`)
    const f = buff(`stat:${key}`)
    return { key, name, base, bonificador: b, competencia: c, equipo: e, buff: f, sumaAlDado: b + c + e + f }
  }

  const principales: LineaPrincipal[] = config.primaryStats.map((p, indice) => ({
    ...linea(p.key, p.name),
    abbr: p.abbr,
    indice,
    secundarias: config.secondaryStats.enabled
      ? (config.secondaryStats.map[p.key] ?? []).map((s) => linea(s.key, s.name))
      : [],
  }))

  const dado = new Map<string, number>()
  for (const p of principales) {
    dado.set(p.key, p.sumaAlDado)
    for (const s of p.secundarias) dado.set(s.key, s.sumaAlDado)
  }

  const ac: ValorAC[] = config.armorClass.map((a) => ({
    key: a.key,
    name: a.name,
    esTirada: a.base === 'd20',
    total:
      (a.base === 'd20' ? 0 : a.base) +
      a.stats.reduce((t, s) => t + (dado.get(s) ?? 0), 0) +
      (a.addProficiency ? prof : 0) +
      equipo(`ac:${a.key}`) +
      buff(`ac:${a.key}`),
  }))

  const recursos: RecursoCalculado[] = config.resources.map((r) => {
    const max = (pj.maximos[r.key] ?? r.base) + equipo(`resource:${r.key}`)
    const gastado = pj.gastos[r.key] ?? 0
    return { key: r.key, name: r.name, color: r.color, spentLabel: r.spentLabel, max, gastado, actual: max - gastado }
  })

  const habilidadesSecundarias: HabilidadSecundariaCalculada[] = pj.habilidadesSecundarias.map((h) => ({
    key: h.key,
    name: h.name,
    stat: h.stat,
    proficient: h.proficient,
    total:
      (h.stat ? (dado.get(h.stat) ?? 0) : 0) +
      (h.proficient ? prof : 0) +
      h.extraBonus +
      (h.key ? equipo(`skill2:${h.key}`) + buff(`skill2:${h.key}`) : 0),
  }))

  return { progreso, competencia: prof, principales, ac, recursos, habilidadesSecundarias }
}
```

- [ ] **Step 6: Correr y ver pasar**

Run: `pnpm test src/domain/rules/sheet.test.ts src/domain/rules/format.test.ts`
Expected: PASS (15 pruebas). Si `formatoNumero(5250)` devuelve `'5250'`, tu Node no soporta `useGrouping: 'always'`: confirma que corres Node 22.12 o superior (`node -v`).

- [ ] **Step 7: Commit**

```bash
git add src/domain/rules/sheet.ts src/domain/rules/sheet.test.ts src/domain/rules/format.ts src/domain/rules/format.test.ts src/domain/fixtures
git commit -m "feat: calcularHoja validada contra el caso del Excel"
```

---

### Task 7: Validación de puntos, peso y negocio

**Files:**
- Create: `src/domain/rules/validation.ts`, `src/domain/rules/inventario.ts`, `src/domain/rules/index.ts`
- Test: `src/domain/rules/validation.test.ts`, `src/domain/rules/inventario.test.ts`

**Interfaces:**
- Consumes: `TemplateConfig`, presets, `sebastianExcel`, `sebastianDemo`.
- Produces:
  - `type ErrorPuntos = { campo: string; mensaje: string }`. Los campos son `stat:<clave>`, `principales` y `pareja:<clave principal>`.
  - `validarPuntos(config: TemplateConfig, base: Readonly<Record<string, number>>): ErrorPuntos[]`
  - `type Ubicacion = 'inventario' | 'baul' | 'equipado'`
  - `type ObjetoConPeso = { ubicacion: Ubicacion; cantidad: number; peso: number }`
  - `pesoTotal(objetos: readonly ObjetoConPeso[], ubicacion: Ubicacion): number`
  - `calcularNegocio(config: TemplateConfig, monto: number): { comision: number; ganancia: number; nombre: string } | null`
  - `src/domain/rules/index.ts` reexporta todo lo público de `config`, `levels`, `modifiers`, `sheet`, `format`, `validation` e `inventario`.

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/domain/rules/validation.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { sebastianDemo, sebastianExcel } from '../fixtures/personajes'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { validarPuntos } from './validation'

const mensajes = (base: Record<string, number>, config = reminiscencia) => validarPuntos(config, base).map((e) => e.mensaje)

describe('validarPuntos', () => {
  test('el caso del Excel y el de la demo son válidos (72 y 144)', () => {
    expect(validarPuntos(reminiscencia, sebastianExcel.base)).toEqual([])
    expect(validarPuntos(reminiscencia, sebastianDemo.base)).toEqual([])
  })

  test('avisa cuántos puntos faltan o sobran, en singular y plural', () => {
    expect(mensajes({ ...sebastianExcel.base, fuerza: 9, estamina: 9, musculatura: 9 })).toContain('Te faltan 3 puntos')
    expect(mensajes({ ...sebastianExcel.base, fuerza: 11, estamina: 11, musculatura: 11 })).toContain('Te falta 1 punto')
    expect(mensajes({ ...sebastianExcel.base, fuerza: 13, estamina: 13, musculatura: 13 })).toContain('Te pasaste por 1 punto')
  })

  test('cada par de secundarias suma el doble de su principal', () => {
    const errores = validarPuntos(reminiscencia, { ...sebastianExcel.base, estamina: 10 })
    expect(errores).toContainEqual({ campo: 'pareja:fuerza', mensaje: 'Estamina y Musculatura deben sumar 24 (llevan 22)' })
  })

  test('una secundaria no puede quedar en 0', () => {
    expect(mensajes({ ...sebastianExcel.base, estamina: 0, musculatura: 24 })).toContain('Estamina debe ser al menos 1')
  })

  test('respeta el rango de creación (5e: 8 a 15)', () => {
    const base = { fuerza: 16, destreza: 12, constitucion: 12, inteligencia: 12, sabiduria: 12, carisma: 8 }
    expect(validarPuntos(dnd5e, base)).toEqual([{ campo: 'stat:fuerza', mensaje: 'Fuerza debe estar entre 8 y 15' }])
  })

  test('pide un número entero si falta una principal', () => {
    const { fuerza: _omitida, ...sinFuerza } = sebastianExcel.base
    expect(mensajes(sinFuerza)).toContain('Asigna un número entero a Fuerza')
  })
})
```

`src/domain/rules/inventario.test.ts`:

```ts
import { expect, test } from 'vitest'
import { dnd5e } from '../presets/dnd5e'
import { reminiscencia } from '../presets/reminiscencia'
import { calcularNegocio, pesoTotal } from './inventario'

test('pesoTotal suma cantidad × peso solo de la ubicación pedida', () => {
  const objetos = [
    { ubicacion: 'inventario' as const, cantidad: 2, peso: 1.5 },
    { ubicacion: 'inventario' as const, cantidad: 1, peso: 0.25 },
    { ubicacion: 'baul' as const, cantidad: 10, peso: 3 },
  ]
  expect(pesoTotal(objetos, 'inventario')).toBe(3.25)
  expect(pesoTotal(objetos, 'baul')).toBe(30)
  expect(pesoTotal(objetos, 'equipado')).toBe(0)
})

test('calcularNegocio redondea la comisión hacia abajo, como el Excel', () => {
  expect(calcularNegocio(reminiscencia, 100)).toEqual({ comision: 30, ganancia: 70, nombre: 'Susurradores' })
  expect(calcularNegocio(reminiscencia, 7)).toEqual({ comision: 2, ganancia: 5, nombre: 'Susurradores' })
})

test('calcularNegocio devuelve null si el módulo está apagado', () => {
  expect(calcularNegocio(dnd5e, 100)).toBeNull()
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/domain/rules/validation.test.ts src/domain/rules/inventario.test.ts`
Expected: FAIL, no se resuelven los módulos.

- [ ] **Step 3: Implementar `validation.ts`**

`src/domain/rules/validation.ts`:

```ts
import type { TemplateConfig } from './config'

export type ErrorPuntos = { campo: string; mensaje: string }

const enteroValido = (v: number | undefined): v is number => v !== undefined && Number.isInteger(v)

/** Reglas de reparto de puntos (spec §9.3). Mensajes listos para mostrar. */
export function validarPuntos(config: TemplateConfig, base: Readonly<Record<string, number>>): ErrorPuntos[] {
  const errores: ErrorPuntos[] = []
  const { min, max } = config.creationRange
  let suma = 0

  for (const p of config.primaryStats) {
    const v = base[p.key]
    if (!enteroValido(v)) {
      errores.push({ campo: `stat:${p.key}`, mensaje: `Asigna un número entero a ${p.name}` })
      continue
    }
    suma += v
    if (v < min || v > max) errores.push({ campo: `stat:${p.key}`, mensaje: `${p.name} debe estar entre ${min} y ${max}` })
  }

  const diferencia = config.pointsTotal - suma
  if (diferencia > 0) {
    errores.push({ campo: 'principales', mensaje: diferencia === 1 ? 'Te falta 1 punto' : `Te faltan ${diferencia} puntos` })
  }
  if (diferencia < 0) {
    const exceso = -diferencia
    errores.push({ campo: 'principales', mensaje: exceso === 1 ? 'Te pasaste por 1 punto' : `Te pasaste por ${exceso} puntos` })
  }

  if (config.secondaryStats.enabled) {
    for (const p of config.primaryStats) {
      const par = config.secondaryStats.map[p.key]
      if (!par) continue
      const [a, b] = par
      const va = base[a.key] ?? 0
      const vb = base[b.key] ?? 0
      for (const [s, v] of [[a, va], [b, vb]] as const) {
        if (!Number.isInteger(v) || v < 1) errores.push({ campo: `stat:${s.key}`, mensaje: `${s.name} debe ser al menos 1` })
      }
      const objetivo = 2 * (base[p.key] ?? 0)
      if (va + vb !== objetivo) {
        errores.push({ campo: `pareja:${p.key}`, mensaje: `${a.name} y ${b.name} deben sumar ${objetivo} (llevan ${va + vb})` })
      }
    }
  }

  return errores
}
```

- [ ] **Step 4: Implementar `inventario.ts` y el índice**

`src/domain/rules/inventario.ts`:

```ts
import type { TemplateConfig } from './config'

export type Ubicacion = 'inventario' | 'baul' | 'equipado'
export type ObjetoConPeso = { ubicacion: Ubicacion; cantidad: number; peso: number }

export function pesoTotal(objetos: readonly ObjetoConPeso[], ubicacion: Ubicacion): number {
  const total = objetos.filter((o) => o.ubicacion === ubicacion).reduce((t, o) => t + o.cantidad * o.peso, 0)
  return Math.round(total * 100) / 100
}

export function calcularNegocio(
  config: TemplateConfig,
  monto: number,
): { comision: number; ganancia: number; nombre: string } | null {
  const negocio = config.modules.business
  if (!negocio.enabled) return null
  const comision = Math.floor((monto * negocio.feePercent) / 100)
  return { comision, ganancia: monto - comision, nombre: negocio.feeName }
}
```

`src/domain/rules/index.ts`:

```ts
export * from './config'
export * from './format'
export * from './inventario'
export * from './levels'
export * from './modifiers'
export * from './sheet'
export * from './validation'
```

- [ ] **Step 5: Correr todo el dominio**

Run: `pnpm test src/domain`
Expected: PASS en todos los archivos del dominio.

- [ ] **Step 6: Commit**

```bash
git add src/domain/rules
git commit -m "feat: validación de puntos, peso de inventario y negocio"
```

---

### Task 8: Interfaz de datos y constructor de SQL

**Files:**
- Create: `src/data/db.ts`, `src/data/local/sql.ts`
- Test: `src/data/local/sql.test.ts`

**Interfaces:**
- Produces (en `src/data/db.ts`):

```ts
export type Claims = { sub: string; aal: 'aal1' | 'aal2'; email?: string }
export type Filter = { eq?: Record<string, unknown>; in?: Record<string, readonly unknown[]> }
export type SelectQuery = Filter & { columns?: readonly string[]; order?: readonly (readonly [string, 'asc' | 'desc'])[]; limit?: number }
export type Change = { table: string; type: 'INSERT' | 'UPDATE' | 'DELETE'; id: string | null }
export interface Db { select; insert; update; remove; rpc; subscribe }   // firmas exactas en el Step 3
export class DbError extends Error { readonly code: string }
```

- Produces (en `src/data/local/sql.ts`): `type Sql = { text: string; params: unknown[] }`, `ident`, `valorParam`, `buildSelect`, `buildInsert`, `buildUpdate`, `buildDelete`, `buildRpc`. Convención de RPC: `select public.<fn>(arg => $1, …) as result`, de modo que cada RPC devuelve **un** valor (jsonb, escalar o void).

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/data/local/sql.test.ts`:

```ts
import { describe, expect, test } from 'vitest'
import { buildDelete, buildInsert, buildRpc, buildSelect, buildUpdate, ident } from './sql'

describe('constructor de SQL', () => {
  test('select con filtros, orden y límite parametrizados', () => {
    expect(buildSelect('mesas', { eq: { master_id: 'u1', archivada: null }, in: { id: ['a', 'b'] }, order: [['created_at', 'desc']], limit: 10 })).toEqual({
      text: 'select * from public."mesas" where "master_id" = $1 and "archivada" is null and "id" in ($2, $3) order by "created_at" desc limit $4',
      params: ['u1', 'a', 'b', 10],
    })
  })

  test('select de columnas concretas y "in" vacío', () => {
    expect(buildSelect('profiles', { columns: ['id', 'nickname'], in: { id: [] } })).toEqual({
      text: 'select "id", "nickname" from public."profiles" where false',
      params: [],
    })
  })

  test('insert de varias filas convierte objetos a JSON', () => {
    expect(buildInsert('templates', [{ name: 'A', config: { v: 1 } }, { name: 'B', config: { v: 2 } }])).toEqual({
      text: 'insert into public."templates" ("name", "config") values ($1, $2), ($3, $4) returning *',
      params: ['A', '{"v":1}', 'B', '{"v":2}'],
    })
  })

  test('insert exige las mismas columnas en todas las filas', () => {
    expect(() => buildInsert('t', [{ a: 1 }, { b: 2 }])).toThrow('Todas las filas deben tener las mismas columnas')
  })

  test('update exige un filtro', () => {
    expect(buildUpdate('profiles', { id: 'u1' }, { first_name: 'Ana' })).toEqual({
      text: 'update public."profiles" set "first_name" = $1 where "id" = $2 returning *',
      params: ['Ana', 'u1'],
    })
    expect(() => buildUpdate('profiles', {}, { first_name: 'Ana' })).toThrow('Una actualización necesita al menos un filtro')
  })

  test('delete exige un filtro', () => {
    expect(buildDelete('notes', { id: 'n1' })).toEqual({ text: 'delete from public."notes" where "id" = $1', params: ['n1'] })
    expect(() => buildDelete('notes', {})).toThrow('Un borrado necesita al menos un filtro')
  })

  test('rpc usa argumentos con nombre y devuelve un solo valor', () => {
    expect(buildRpc('join_mesa_by_code', { code: 'K7QXM2' })).toEqual({
      text: 'select public."join_mesa_by_code"("code" => $1) as result',
      params: ['K7QXM2'],
    })
  })

  test('rechaza identificadores peligrosos', () => {
    expect(() => ident('mesas; drop table x')).toThrow('Identificador no válido')
    expect(() => buildSelect('Mesas')).toThrow('Identificador no válido')
  })
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/data/local/sql.test.ts`
Expected: FAIL, no se resuelve `./sql`.

- [ ] **Step 3: Implementar la interfaz `Db`**

`src/data/db.ts`:

```ts
/** Claims del usuario que hace la consulta; RLS los lee con auth.uid() y auth.jwt() (spec §7). */
export type Claims = { sub: string; aal: 'aal1' | 'aal2'; email?: string }

export type Filter = { eq?: Record<string, unknown>; in?: Record<string, readonly unknown[]> }
export type SelectQuery = Filter & {
  columns?: readonly string[]
  order?: readonly (readonly [string, 'asc' | 'desc'])[]
  limit?: number
}

/** Aviso de cambio en una tabla. Solo trae el id: quien escucha vuelve a consultar. */
export type Change = { table: string; type: 'INSERT' | 'UPDATE' | 'DELETE'; id: string | null }

export interface Db {
  select<T>(table: string, q?: SelectQuery): Promise<T[]>
  insert<T>(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): Promise<T[]>
  update<T>(table: string, match: Record<string, unknown>, patch: Record<string, unknown>): Promise<T[]>
  remove(table: string, match: Record<string, unknown>): Promise<void>
  rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T>
  subscribe(channel: { table: string }, cb: (change: Change) => void): () => void
}

/** Error de la base con su código SQLSTATE (p. ej. 23505, 42501, P0001). */
export class DbError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'DbError'
    this.code = code
  }
}
```

- [ ] **Step 4: Implementar el constructor de SQL**

`src/data/local/sql.ts`:

```ts
import type { Filter, SelectQuery } from '../db'

export type Sql = { text: string; params: unknown[] }

const IDENT = /^[a-z_][a-z0-9_]*$/

export function ident(nombre: string): string {
  if (!IDENT.test(nombre)) throw new Error(`Identificador no válido: ${nombre}`)
  return `"${nombre}"`
}

const tabla = (t: string) => `public.${ident(t)}`

export function valorParam(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString()
  if (v !== null && typeof v === 'object') return JSON.stringify(v)
  return v
}

class Params {
  readonly list: unknown[] = []
  add(v: unknown): string {
    this.list.push(valorParam(v))
    return `$${this.list.length}`
  }
}

function where(f: Filter, p: Params): string {
  const partes: string[] = []
  for (const [col, v] of Object.entries(f.eq ?? {})) {
    partes.push(v === null ? `${ident(col)} is null` : `${ident(col)} = ${p.add(v)}`)
  }
  for (const [col, vs] of Object.entries(f.in ?? {})) {
    partes.push(vs.length === 0 ? 'false' : `${ident(col)} in (${vs.map((v) => p.add(v)).join(', ')})`)
  }
  return partes.length > 0 ? ` where ${partes.join(' and ')}` : ''
}

export function buildSelect(table: string, q: SelectQuery = {}): Sql {
  const p = new Params()
  const columnas = q.columns && q.columns.length > 0 ? q.columns.map(ident).join(', ') : '*'
  let text = `select ${columnas} from ${tabla(table)}${where(q, p)}`
  if (q.order && q.order.length > 0) {
    text += ` order by ${q.order.map(([c, d]) => `${ident(c)} ${d === 'desc' ? 'desc' : 'asc'}`).join(', ')}`
  }
  if (q.limit !== undefined) text += ` limit ${p.add(Math.max(0, Math.floor(q.limit)))}`
  return { text, params: p.list }
}

export function buildInsert(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): Sql {
  const lista = Array.isArray(rows) ? rows : [rows]
  const primera = lista[0]
  if (!primera) throw new Error('No hay filas para insertar')
  const columnas = Object.keys(primera)
  if (columnas.length === 0 && lista.length === 1) {
    return { text: `insert into ${tabla(table)} default values returning *`, params: [] }
  }
  for (const r of lista) {
    if (Object.keys(r).length !== columnas.length || !columnas.every((c) => c in r)) {
      throw new Error('Todas las filas deben tener las mismas columnas')
    }
  }
  const p = new Params()
  const valores = lista.map((r) => `(${columnas.map((c) => p.add(r[c])).join(', ')})`).join(', ')
  return {
    text: `insert into ${tabla(table)} (${columnas.map(ident).join(', ')}) values ${valores} returning *`,
    params: p.list,
  }
}

export function buildUpdate(table: string, match: Record<string, unknown>, patch: Record<string, unknown>): Sql {
  const p = new Params()
  const sets = Object.entries(patch).map(([c, v]) => `${ident(c)} = ${p.add(v)}`)
  if (sets.length === 0) throw new Error('No hay cambios para guardar')
  const w = where({ eq: match }, p)
  if (!w) throw new Error('Una actualización necesita al menos un filtro')
  return { text: `update ${tabla(table)} set ${sets.join(', ')}${w} returning *`, params: p.list }
}

export function buildDelete(table: string, match: Record<string, unknown>): Sql {
  const p = new Params()
  const w = where({ eq: match }, p)
  if (!w) throw new Error('Un borrado necesita al menos un filtro')
  return { text: `delete from ${tabla(table)}${w}`, params: p.list }
}

export function buildRpc(fn: string, args: Record<string, unknown> = {}): Sql {
  const p = new Params()
  const lista = Object.entries(args).map(([k, v]) => `${ident(k)} => ${p.add(v)}`)
  return { text: `select public.${ident(fn)}(${lista.join(', ')}) as result`, params: p.list }
}
```

- [ ] **Step 5: Correr y ver pasar**

Run: `pnpm test src/data/local/sql.test.ts`
Expected: PASS (8 pruebas).

- [ ] **Step 6: Commit**

```bash
git add src/data
git commit -m "feat: interfaz Db y constructor de SQL parametrizado"
```

---

### Task 9: Backend local con PGlite y migración base

**Files:**
- Create: `supabase/migrations/20261210000001_base.sql`, `src/data/local/auth-stub.sql`, `src/data/local/migrations.ts`, `src/data/local/pglite-db.ts`
- Test: `src/data/local/pglite-db.test.ts`

**Interfaces:**
- Consumes: `Db`, `Claims`, `Change`, `DbError` (Task 8); `buildSelect`, `buildInsert`, `buildUpdate`, `buildDelete`, `buildRpc`, `Sql` (Task 8).
- Produces:
  - `type LocalBackend = { pg: PGlite; asUser(claims: Claims): Db; asService(): Db; close(): Promise<void> }`
  - `createLocalBackend(opts?: { dataDir?: string }): Promise<LocalBackend>`. Sin `dataDir` la base vive en memoria; con `'idb://grimorio'` persiste en el navegador.
  - Esquema SQL: `public.set_updated_at()`, `public.is_aal2()`, `public.profiles` (`id`, `first_name`, `last_name`, `nickname` citext único, `avatar_path`, `accepted_privacy_at`, `created_at`, `updated_at`) con RLS, y el trigger `on_auth_user_created`.
  - Nota: el Realtime local **no filtra por RLS**, porque solo avisa la tabla, el tipo y el id, y quien escucha vuelve a consultar con sus permisos.

- [ ] **Step 1: Escribir la migración base**

`supabase/migrations/20261210000001_base.sql`:

```sql
-- Esquema base de Grimorio (spec §4.1 y §7). Corre igual en Supabase y en PGlite.
create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ¿La sesión pasó el segundo factor? Todas las políticas de juego lo exigen.
create or replace function public.is_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text not null check (char_length(last_name) between 1 and 60),
  nickname extensions.citext not null unique check (nickname ~ '^[A-Za-z0-9_]{3,20}$'),
  avatar_path text,
  accepted_privacy_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

-- Leer el propio perfil se permite con aal1: el onboarding lo necesita antes del 2FA (spec §7).
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid() and public.is_aal2()) with check (id = auth.uid());

-- Crea el perfil con los datos que el registro manda en los metadatos.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, first_name, last_name, nickname)
  values (
    new.id,
    new.raw_user_meta_data ->> 'first_name',
    new.raw_user_meta_data ->> 'last_name',
    new.raw_user_meta_data ->> 'nickname'
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
```

- [ ] **Step 2: Escribir la imitación de Supabase para PGlite**

`src/data/local/auth-stub.sql`:

```sql
-- SOLO modo local (PGlite). Imita lo mínimo de Supabase: roles, esquema auth, extensiones
-- y permisos por defecto. Es idempotente para poder correr sobre una base persistida.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;

create schema if not exists extensions;
create schema if not exists auth;
create schema if not exists local_meta;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  phone text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  phone_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(auth.jwt() ->> 'role', 'anon')
$$;

grant usage on schema extensions, auth, public to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

create table if not exists local_meta.migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

-- Emula Realtime: avisa tabla, operación e id por LISTEN/NOTIFY.
create or replace function local_meta.notify_change() returns trigger language plpgsql as $$
begin
  perform pg_notify(
    'db_changes',
    json_build_object('table', tg_table_name, 'type', tg_op, 'id', to_jsonb(coalesce(new, old)) ->> 'id')::text
  );
  return null;
end $$;
```

- [ ] **Step 3: Escribir las pruebas (fallan)**

`src/data/local/pglite-db.test.ts`:

```ts
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { DbError, type Change } from '../db'
import { createLocalBackend, type LocalBackend } from './pglite-db'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const metadatos = (first_name: string, last_name: string, nickname: string) =>
  JSON.stringify({ first_name, last_name, nickname })

let backend: LocalBackend

beforeAll(async () => {
  backend = await createLocalBackend()
  await backend.pg.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, 'seba@example.com', $2), ($3, 'laura@example.com', $4)`,
    [A, metadatos('Sebastián', 'Rojas', 'Seba'), B, metadatos('Laura', 'Gómez', 'LauraM')],
  )
}, 30_000)

afterAll(async () => {
  await backend.close()
})

describe('backend local (PGlite)', () => {
  test('al registrarse se crea el perfil con los metadatos', async () => {
    const filas = await backend.asService().select<{ nickname: string }>('profiles', { order: [['nickname', 'asc']] })
    expect(filas.map((f) => f.nickname)).toEqual(['LauraM', 'Seba'])
  })

  test('cada quien ve solo su perfil, incluso antes del 2FA', async () => {
    const filas = await backend.asUser({ sub: A, aal: 'aal1' }).select<{ id: string }>('profiles')
    expect(filas.map((f) => f.id)).toEqual([A])
  })

  test('editar el perfil exige aal2', async () => {
    const sin2fa = await backend.asUser({ sub: A, aal: 'aal1' }).update('profiles', { id: A }, { first_name: 'Sebas' })
    expect(sin2fa).toEqual([])
    const con2fa = await backend.asUser({ sub: A, aal: 'aal2' }).update<{ first_name: string }>('profiles', { id: A }, { first_name: 'Sebas' })
    expect(con2fa.map((f) => f.first_name)).toEqual(['Sebas'])
  })

  test('nadie edita el perfil de otra persona', async () => {
    const filas = await backend.asUser({ sub: A, aal: 'aal2' }).update('profiles', { id: B }, { first_name: 'X' })
    expect(filas).toEqual([])
  })

  test('el nick es único sin distinguir mayúsculas', async () => {
    await expect(
      backend.pg.query(`insert into auth.users (email, raw_user_meta_data) values ('otro@example.com', $1)`, [
        metadatos('Otro', 'Más', 'seba'),
      ]),
    ).rejects.toMatchObject({ code: '23505' })
  })

  test('los errores llegan como DbError con su código', async () => {
    const promesa = backend.asService().insert('profiles', { id: A, first_name: 'X', last_name: 'Y', nickname: 'a' })
    await expect(promesa).rejects.toBeInstanceOf(DbError)
    await expect(promesa).rejects.toMatchObject({ code: '23514' })
  })

  test('avisa los cambios de una tabla', async () => {
    const recibidos: Change[] = []
    const cancelar = backend.asUser({ sub: A, aal: 'aal2' }).subscribe({ table: 'profiles' }, (c) => recibidos.push(c))
    await backend.asUser({ sub: A, aal: 'aal2' }).update('profiles', { id: A }, { last_name: 'Rojas Díaz' })
    await new Promise((r) => setTimeout(r, 50))
    cancelar()
    expect(recibidos).toContainEqual({ table: 'profiles', type: 'UPDATE', id: A })
  })
})
```

- [ ] **Step 4: Correr y ver fallar**

Run: `pnpm test src/data/local/pglite-db.test.ts`
Expected: FAIL, no se resuelve `./pglite-db`.

- [ ] **Step 5: Implementar el cargador de migraciones**

`src/data/local/migrations.ts`:

```ts
/** Migraciones de supabase/migrations, ordenadas por nombre (timestamp). */
const archivos = import.meta.glob('/supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

export const migrations: { name: string; sql: string }[] = Object.keys(archivos)
  .sort()
  .map((ruta) => ({ name: ruta.split('/').pop() ?? ruta, sql: archivos[ruta] ?? '' }))
```

- [ ] **Step 6: Implementar `createLocalBackend`**

`src/data/local/pglite-db.ts`:

```ts
import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { DbError, type Change, type Claims, type Db, type SelectQuery } from '../db'
import authStub from './auth-stub.sql?raw'
import { migrations } from './migrations'
import { buildDelete, buildInsert, buildRpc, buildSelect, buildUpdate, type Sql } from './sql'

export type LocalBackend = {
  pg: PGlite
  asUser(claims: Claims): Db
  asService(): Db
  close(): Promise<void>
}

type Listener = (change: Change) => void

function toDbError(e: unknown): DbError {
  if (e instanceof DbError) return e
  const err = e as { code?: unknown; message?: unknown }
  return new DbError(
    typeof err.code === 'string' ? err.code : 'unknown',
    typeof err.message === 'string' ? err.message : 'Error desconocido',
  )
}

/** Base Postgres en el navegador (o en Node) que se comporta como Supabase: mismas migraciones y RLS. */
export async function createLocalBackend(opts: { dataDir?: string } = {}): Promise<LocalBackend> {
  const pg = await PGlite.create({ ...(opts.dataDir ? { dataDir: opts.dataDir } : {}), extensions: { citext, pgcrypto } })
  await pg.exec(authStub)

  for (const m of migrations) {
    const aplicada = await pg.query('select 1 from local_meta.migrations where name = $1', [m.name])
    if (aplicada.rows.length > 0) continue
    await pg.transaction(async (tx) => {
      await tx.exec(m.sql)
      await tx.query('insert into local_meta.migrations (name) values ($1)', [m.name])
    })
  }

  await pg.exec(`do $$ declare t record; begin
    for t in select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' loop
      execute format('drop trigger if exists local_changes on public.%I', t.table_name);
      execute format('create trigger local_changes after insert or update or delete on public.%I for each row execute function local_meta.notify_change()', t.table_name);
    end loop;
  end $$;`)

  const listeners = new Map<string, Set<Listener>>()
  const unlisten = await pg.listen('db_changes', (payload) => {
    const change = JSON.parse(payload) as Change
    listeners.get(change.table)?.forEach((cb) => cb(change))
  })

  const run = async <T>(claims: Claims | null, sql: Sql): Promise<T[]> => {
    try {
      if (!claims) return (await pg.query<T>(sql.text, sql.params)).rows
      return await pg.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
          JSON.stringify({ role: 'authenticated', ...claims }),
        ])
        await tx.exec('set local role authenticated')
        return (await tx.query<T>(sql.text, sql.params)).rows
      })
    } catch (e) {
      throw toDbError(e)
    }
  }

  const makeDb = (claims: Claims | null): Db => ({
    select: <T,>(table: string, q?: SelectQuery) => run<T>(claims, buildSelect(table, q)),
    insert: <T,>(table: string, rows: Record<string, unknown> | Record<string, unknown>[]) =>
      run<T>(claims, buildInsert(table, rows)),
    update: <T,>(table: string, match: Record<string, unknown>, patch: Record<string, unknown>) =>
      run<T>(claims, buildUpdate(table, match, patch)),
    remove: async (table: string, match: Record<string, unknown>) => {
      await run(claims, buildDelete(table, match))
    },
    rpc: async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
      const filas = await run<{ result: T }>(claims, buildRpc(fn, args))
      return filas[0]?.result as T
    },
    subscribe: ({ table }, cb) => {
      const conjunto = listeners.get(table) ?? new Set<Listener>()
      conjunto.add(cb)
      listeners.set(table, conjunto)
      return () => {
        conjunto.delete(cb)
      }
    },
  })

  return {
    pg,
    asUser: (claims) => makeDb(claims),
    asService: () => makeDb(null),
    close: async () => {
      await unlisten()
      await pg.close()
    },
  }
}
```

- [ ] **Step 7: Correr y ver pasar**

Run: `pnpm test src/data`
Expected: PASS (15 pruebas entre `sql` y `pglite-db`).

- [ ] **Step 8: Verificar tipos y commit**

Run: `pnpm typecheck`
Expected: sin errores.

```bash
git add supabase src/data
git commit -m "feat: backend local PGlite con auth simulado, migración base y RLS de perfiles"
```

---

### Task 10: Tema Forja: tokens, fuentes y contraste

**Files:**
- Create: `src/ui/contrast.ts`, `src/ui/tokens.ts`
- Modify: `src/index.css` (reemplazo completo)
- Test: `src/ui/tokens.test.ts`

**Interfaces:**
- Produces:
  - `luminancia(hex: string): number`, `contraste(a: string, b: string): number`, `mezclar(fondo: string, tono: string, alfa: number): string` (hex)
  - `base` (objeto de colores base), `statPalette` (tupla de 8 `{ nombre, tone, ink }`), `resourceColors` (`vida | mana | cordura` → `{ fill, ink }`), `sectionColors` (`hoja, habilidades, equipo, inventario, misiones, informacion, conocidos, debilidades, armorClass`), `statusColors` (`success, warning, danger`)
  - `colorEstadistica(indice: number): { nombre: string; tone: string; ink: string }`, `tinte(hex: string, alfa: number): string` (`rgba(...)`)
  - Clases de Tailwind disponibles: `bg-bg`, `bg-sidebar`, `bg-surface-1`, `bg-surface-2`, `border-line`, `bg-track`, `text-text`, `text-text-soft`, `text-text-muted`, `font-display`, `font-sans`, `rounded-card`, `rounded-control`, `*-brasa`, `*-brasa-ink` (y así con jade, ámbar, cielo, violeta, rosa, lima y cian), `*-bronce`, `*-acero`, `*-vida(-ink)`, `*-mana(-ink)` y `*-cordura(-ink)`.

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/ui/tokens.test.ts`:

```ts
// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { contraste, mezclar } from './contrast'
import { base, resourceColors, sectionColors, statPalette, statusColors } from './tokens'

const superficies = [base.bg, base.surface1, base.surface2, base.surfaceSidebar]
const textos = {
  text: base.text,
  textSoft: base.textSoft,
  textMuted: base.textMuted,
  ...Object.fromEntries(statPalette.map((c) => [`ink-${c.nombre}`, c.ink])),
  ...Object.fromEntries(Object.entries(resourceColors).map(([k, c]) => [`ink-${k}`, c.ink])),
  ...sectionColors,
  ...statusColors,
}

describe('contraste del tema Forja (WCAG 2.2 AA)', () => {
  test('contraste() reproduce valores conocidos', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contraste('#f0ebe6', '#151315')).toBeCloseTo(15.6, 1)
  })

  test.each(Object.entries(textos))('%s se lee sobre todas las superficies (≥ 4,5:1)', (_nombre, color) => {
    for (const s of superficies) expect(contraste(color, s)).toBeGreaterThanOrEqual(4.5)
  })

  test.each(statPalette.map((c) => [c.nombre, c] as const))('la tinta de %s se lee sobre su propio tinte', (_n, c) => {
    const fondo = mezclar(base.bg, c.tone, 0.07)
    expect(contraste(c.ink, fondo)).toBeGreaterThanOrEqual(4.5)
    expect(contraste(base.textSoft, fondo)).toBeGreaterThanOrEqual(4.5)
  })

  test('las barras se distinguen de su pista (≥ 3:1)', () => {
    for (const c of [...Object.values(resourceColors).map((r) => r.fill), ...statPalette.map((s) => s.tone)]) {
      expect(contraste(c, base.track)).toBeGreaterThanOrEqual(3)
    }
  })

  test('el texto oscuro se lee sobre los botones de color', () => {
    for (const c of Object.values(sectionColors)) expect(contraste(base.bg, c)).toBeGreaterThanOrEqual(4.5)
  })

  test('index.css declara los mismos valores que tokens.ts', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
    const esperados: [string, string][] = [
      ['--color-bg', base.bg], ['--color-sidebar', base.surfaceSidebar], ['--color-surface-1', base.surface1],
      ['--color-surface-2', base.surface2], ['--color-line', base.border], ['--color-track', base.track],
      ['--color-text', base.text], ['--color-text-soft', base.textSoft], ['--color-text-muted', base.textMuted],
      ...statPalette.flatMap((c): [string, string][] => [[`--color-${c.nombre}`, c.tone], [`--color-${c.nombre}-ink`, c.ink]]),
      ...Object.entries(resourceColors).flatMap(([k, c]): [string, string][] => [[`--color-${k}`, c.fill], [`--color-${k}-ink`, c.ink]]),
      ['--color-bronce', sectionColors.equipo], ['--color-acero', sectionColors.armorClass],
    ]
    for (const [variable, valor] of esperados) expect(css).toContain(`${variable}: ${valor};`)
  })
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/ui/tokens.test.ts`
Expected: FAIL, no se resuelven `./contrast` ni `./tokens`.

- [ ] **Step 3: Implementar el contraste**

`src/ui/contrast.ts`:

```ts
const canal = (hex: string, i: number) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Luminancia relativa WCAG de un color #rrggbb. */
export function luminancia(hex: string): number {
  const h = hex.replace('#', '')
  return 0.2126 * canal(h, 0) + 0.7152 * canal(h, 2) + 0.0722 * canal(h, 4)
}

export function contraste(a: string, b: string): number {
  const la = luminancia(a)
  const lb = luminancia(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Color opaco que resulta de poner `tono` con opacidad `alfa` sobre `fondo`. */
export function mezclar(fondo: string, tono: string, alfa: number): string {
  const f = fondo.replace('#', '')
  const t = tono.replace('#', '')
  const mezcla = (i: number) =>
    Math.round(parseInt(f.slice(i, i + 2), 16) * (1 - alfa) + parseInt(t.slice(i, i + 2), 16) * alfa)
      .toString(16)
      .padStart(2, '0')
  return `#${mezcla(0)}${mezcla(2)}${mezcla(4)}`
}
```

- [ ] **Step 4: Implementar los tokens**

`src/ui/tokens.ts`:

```ts
/** Tema Forja (spec §11.1). Mantener en sincronía con src/index.css: lo verifica tokens.test.ts. */
export const base = {
  bg: '#151315',
  surfaceSidebar: '#121012',
  surface1: '#1d1a1d',
  surface2: '#241f24',
  border: '#2f2a2f',
  track: '#2a252a',
  text: '#f0ebe6',
  textSoft: '#c4bcb5',
  textMuted: '#b3aaa3',
  brand: '#f08a5d',
} as const

export const statPalette = [
  { nombre: 'brasa', tone: '#f08a5d', ink: '#f6a983' },
  { nombre: 'jade', tone: '#5cc9a7', ink: '#86dcc0' },
  { nombre: 'ambar', tone: '#e6b450', ink: '#f0cb7e' },
  { nombre: 'cielo', tone: '#6fb3f2', ink: '#98c9f6' },
  { nombre: 'violeta', tone: '#b394f0', ink: '#c9b2f5' },
  { nombre: 'rosa', tone: '#f07fa8', ink: '#f5a3c1' },
  { nombre: 'lima', tone: '#a8cf5a', ink: '#c3e08a' },
  { nombre: 'cian', tone: '#62c6dc', ink: '#86d6e4' },
] as const

export const resourceColors = {
  vida: { fill: '#ef6f6a', ink: '#f49a96' },
  mana: { fill: '#5fa8f0', ink: '#92c3f5' },
  cordura: { fill: '#c08cf0', ink: '#d3b3f5' },
} as const

export const sectionColors = {
  hoja: '#f6a983',
  habilidades: '#86d6e4',
  equipo: '#e2b98c',
  inventario: '#f0cb7e',
  misiones: '#98c9f6',
  informacion: '#86dcc0',
  conocidos: '#c9b2f5',
  debilidades: '#f5a3c1',
  armorClass: '#b6c8da',
} as const

export const statusColors = { success: '#86dcc0', warning: '#f0cb7e', danger: '#f49a96' } as const

export function colorEstadistica(indice: number): { nombre: string; tone: string; ink: string } {
  return statPalette[((indice % statPalette.length) + statPalette.length) % statPalette.length] ?? statPalette[0]
}

export function tinte(hex: string, alfa: number): string {
  const h = hex.replace('#', '')
  const c = (i: number) => parseInt(h.slice(i, i + 2), 16)
  return `rgba(${c(0)}, ${c(2)}, ${c(4)}, ${alfa})`
}
```

- [ ] **Step 5: Reemplazar `src/index.css` con el tema completo**

`src/index.css`:

```css
@import "tailwindcss";
@import "@fontsource-variable/literata/opsz.css";
@import "@fontsource-variable/literata/opsz-italic.css";
@import "@fontsource/nunito/400.css";
@import "@fontsource/nunito/600.css";
@import "@fontsource/nunito/700.css";

/* Tema Forja (spec §11.1). Mantener en sincronía con src/ui/tokens.ts. */
@theme {
  --color-bg: #151315;
  --color-sidebar: #121012;
  --color-surface-1: #1d1a1d;
  --color-surface-2: #241f24;
  --color-line: #2f2a2f;
  --color-track: #2a252a;
  --color-text: #f0ebe6;
  --color-text-soft: #c4bcb5;
  --color-text-muted: #b3aaa3;
  --color-brasa: #f08a5d;
  --color-brasa-ink: #f6a983;
  --color-jade: #5cc9a7;
  --color-jade-ink: #86dcc0;
  --color-ambar: #e6b450;
  --color-ambar-ink: #f0cb7e;
  --color-cielo: #6fb3f2;
  --color-cielo-ink: #98c9f6;
  --color-violeta: #b394f0;
  --color-violeta-ink: #c9b2f5;
  --color-rosa: #f07fa8;
  --color-rosa-ink: #f5a3c1;
  --color-lima: #a8cf5a;
  --color-lima-ink: #c3e08a;
  --color-cian: #62c6dc;
  --color-cian-ink: #86d6e4;
  --color-bronce: #e2b98c;
  --color-acero: #b6c8da;
  --color-vida: #ef6f6a;
  --color-vida-ink: #f49a96;
  --color-mana: #5fa8f0;
  --color-mana-ink: #92c3f5;
  --color-cordura: #c08cf0;
  --color-cordura-ink: #d3b3f5;
  --font-display: "Literata Variable", Georgia, serif;
  --font-sans: "Nunito", ui-sans-serif, system-ui, sans-serif;
  --radius-card: 14px;
  --radius-control: 10px;
}

@layer base {
  html {
    background: var(--color-bg);
    color: var(--color-text);
    font-family: var(--font-sans);
    -webkit-font-smoothing: antialiased;
  }
  body {
    margin: 0;
    font-size: 16px;
    line-height: 1.5;
  }
  @media (min-width: 1024px) {
    body {
      font-size: 15px;
    }
  }
  :focus-visible {
    outline: 2px solid var(--color-text);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      transition-duration: 0.01ms !important;
    }
  }
}
```

- [ ] **Step 6: Correr y ver pasar; compilar**

Run: `pnpm test src/ui/tokens.test.ts && pnpm build`
Expected: todas las pruebas de contraste pasan y el build termina con `✓ built`.

- [ ] **Step 7: Commit**

```bash
git add src/ui src/index.css
git commit -m "feat: tema Forja con tokens, fuentes y prueba de contraste"
```

---

### Task 11: Componentes base

**Files:**
- Create: `src/ui/Icon.tsx`, `src/ui/Button.tsx`, `src/ui/SectionPanel.tsx`, `src/ui/StatCard.tsx`, `src/ui/ResourceBar.tsx`
- Test: `src/ui/components.test.tsx`

**Interfaces:**
- Consumes: `LineaPrincipal`, `RecursoCalculado` (Task 6); `formatoBono` (Task 6); `colorEstadistica`, `tinte`, `resourceColors`, `statPalette` (Task 10).
- Produces:
  - `type IconName = 'hoja' | 'habilidades' | 'equipo' | 'inventario' | 'misiones' | 'informacion' | 'conocidos' | 'debilidades' | 'escudo' | 'estadisticas' | 'vida' | 'mana' | 'cordura' | 'forja'`
  - `Icon({ name, color?, size?, label? })`: decorativo (`aria-hidden`) salvo que lleve `label`.
  - `Button(props: ButtonHTMLAttributes & { variant?: 'primary' | 'secondary'; color?: string })`: `type="button"` por defecto; alto mínimo de 44 px.
  - `SectionPanel({ title, icon, color, actions?, children, className? })`: `<section>` con nombre accesible igual a `title`.
  - `StatCard({ linea }: { linea: LineaPrincipal })`
  - `ResourceBar({ recurso }: { recurso: RecursoCalculado })`

- [ ] **Step 1: Escribir las pruebas (fallan)**

`src/ui/components.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { sebastianDemo } from '@/domain/fixtures/personajes'
import { reminiscencia } from '@/domain/presets/reminiscencia'
import { calcularHoja } from '@/domain/rules/sheet'
import { Button } from './Button'
import { Icon } from './Icon'
import { ResourceBar } from './ResourceBar'
import { SectionPanel } from './SectionPanel'
import { StatCard } from './StatCard'

const hoja = calcularHoja(reminiscencia, sebastianDemo)

describe('componentes base', () => {
  test('StatCard muestra la principal, su suma al dado y sus secundarias', () => {
    render(<StatCard linea={hoja.principales[3]!} />)
    const tarjeta = screen.getByRole('article')
    expect(within(tarjeta).getByRole('heading', { level: 3, name: 'Inteligencia' })).toBeInTheDocument()
    expect(within(tarjeta).getByText('INT')).toBeInTheDocument()
    expect(within(tarjeta).getByText('base 10')).toBeInTheDocument()
    expect(within(tarjeta).getByText('Conocimiento · 12')).toBeInTheDocument()
    expect(within(tarjeta).getByText('−1')).toBeInTheDocument()
  })

  test('ResourceBar muestra el actual sobre el máximo', () => {
    render(<ResourceBar recurso={hoja.recursos[0]!} />)
    expect(screen.getByText('Vida')).toBeInTheDocument()
    expect(screen.getByText('14 / 20')).toBeInTheDocument()
  })

  test('SectionPanel es una región con nombre', () => {
    render(
      <SectionPanel title="Armor class" icon="escudo" color="#b6c8da">
        <p>contenido</p>
      </SectionPanel>,
    )
    expect(screen.getByRole('region', { name: 'Armor class' })).toHaveTextContent('contenido')
  })

  test('Button es type="button" por defecto y mide al menos 44 px', () => {
    render(<Button variant="primary" color="#86d6e4">Sumar un veinte</Button>)
    const boton = screen.getByRole('button', { name: 'Sumar un veinte' })
    expect(boton).toHaveAttribute('type', 'button')
    expect(boton.className).toContain('min-h-11')
    expect(boton).toHaveStyle({ background: '#86d6e4' })
  })

  test('Icon es decorativo salvo que tenga etiqueta', () => {
    const { container } = render(<Icon name="vida" />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    render(<Icon name="mana" label="Maná" />)
    expect(screen.getByRole('img', { name: 'Maná' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/ui/components.test.tsx`
Expected: FAIL, no se resuelven los componentes.

- [ ] **Step 3: Implementar `Icon`**

`src/ui/Icon.tsx`:

```tsx
const RUTAS = {
  hoja: 'M6 3h12v18H6Z M9 8h6M9 12h6M9 16h4',
  habilidades: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8l1.5 2.5L16 12l-2.5 1.5L12 16l-1.5-2.5L8 12l2.5-1.5Z',
  equipo: 'M20 4 9 15M20 4h-5M20 4v5M7 13l4 4M5 19l3-3',
  inventario: 'M4 8h16v12H4Z M8 8V5h8v3M4 13h16',
  misiones: 'M5 4v17M5 4h12l-3 4 3 4H5',
  informacion: 'M4 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H4Z M20 5h-6M20 5v13h-6',
  conocidos: 'M9 4.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7Z M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .8 3 2.8 3 6',
  debilidades: 'M12 4 21 20H3Z M12 10v4M12 17v.5',
  escudo: 'M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z',
  estadisticas: 'M12 3 20 7.5v9L12 21l-8-4.5v-9Z M12 7l4.5 7.5h-9Z',
  vida: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z',
  mana: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z',
  cordura: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6Z',
  forja: 'M4 15h12l4-4H8Z M7 15v3h6v-3M10 18v3 M14 4l1 3M18 5l-1.5 2.5M10 5l1.5 2.5',
} as const

export type IconName = keyof typeof RUTAS

export function Icon({
  name,
  color = 'currentColor',
  size = 20,
  label,
}: {
  name: IconName
  color?: string
  size?: number
  label?: string
}) {
  const accesibilidad = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-none"
      {...accesibilidad}
    >
      <path d={RUTAS[name]} />
    </svg>
  )
}
```

- [ ] **Step 4: Implementar `Button` y `SectionPanel`**

`src/ui/Button.tsx`:

```tsx
import type { ButtonHTMLAttributes } from 'react'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> & {
  variant?: 'primary' | 'secondary'
  /** Color de la sección. En primary es el fondo (texto #151315); en secondary, el borde y el texto. */
  color?: string
}

export function Button({ variant = 'secondary', color = '#f6a983', type = 'button', className = '', style, ...rest }: Props) {
  const comun = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 font-bold transition-colors disabled:opacity-60'
  const estilo = variant === 'primary' ? { background: color, color: '#151315', ...style } : { borderColor: color, color, ...style }
  const variante = variant === 'primary' ? 'hover:brightness-110' : 'border bg-transparent hover:bg-surface-2'
  return <button type={type} className={`${comun} ${variante} ${className}`} style={estilo} {...rest} />
}
```

`src/ui/SectionPanel.tsx`:

```tsx
import { useId, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function SectionPanel({
  title,
  icon,
  color,
  actions,
  children,
  className = '',
}: {
  title: string
  icon: IconName
  color: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={`rounded-card border border-line bg-surface-1 p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <Icon name={icon} color={color} />
        <h2 id={id} className="m-0 font-display text-lg font-semibold" style={{ color }}>
          {title}
        </h2>
        {actions ? <div className="ml-auto">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}
```

- [ ] **Step 5: Implementar `StatCard` y `ResourceBar`**

`src/ui/StatCard.tsx`:

```tsx
import { formatoBono } from '@/domain/rules/format'
import type { LineaPrincipal } from '@/domain/rules/sheet'
import { colorEstadistica, tinte } from './tokens'

export function StatCard({ linea }: { linea: LineaPrincipal }) {
  const { tone, ink } = colorEstadistica(linea.indice)
  const borde = tinte(tone, 0.32)
  return (
    <article className="flex flex-col gap-2.5 rounded-card border p-4" style={{ background: tinte(tone, 0.07), borderColor: borde }}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-11 flex-none place-items-center rounded-full border-[1.5px] text-[13px] font-bold tracking-wide"
          style={{ borderColor: ink, color: ink }}
        >
          {linea.abbr}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="m-0 font-display text-lg font-semibold">{linea.name}</h3>
          <p className="m-0 text-[13px] text-text-muted">base {linea.base}</p>
        </div>
        <p className="m-0 font-display text-3xl font-bold tabular-nums" style={{ color: ink }}>
          <span className="sr-only">Suma al dado </span>
          {formatoBono(linea.sumaAlDado)}
        </p>
      </div>
      {linea.secundarias.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 border-t p-0 pt-2" style={{ borderColor: borde }}>
          {linea.secundarias.map((s) => (
            <li key={s.key} className="flex justify-between text-sm">
              <span className="text-text-soft">
                {s.name} · {s.base}
              </span>
              <span className="font-bold tabular-nums">{formatoBono(s.sumaAlDado)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}
```

`src/ui/ResourceBar.tsx`:

```tsx
import type { RecursoCalculado } from '@/domain/rules/sheet'
import { resourceColors, statPalette } from './tokens'

export function ResourceBar({ recurso }: { recurso: RecursoCalculado }) {
  const color = recurso.color === 'otro' ? { fill: statPalette[6].tone, ink: statPalette[6].ink } : resourceColors[recurso.color]
  const porcentaje = recurso.max > 0 ? Math.min(100, Math.max(0, (recurso.actual / recurso.max) * 100)) : 0
  return (
    <div className="rounded-card border border-line bg-surface-1 px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-bold" style={{ color: color.ink }}>
          {recurso.name}
        </span>
        <span className="font-display text-xl font-bold tabular-nums">
          {recurso.actual} / {recurso.max}
        </span>
      </div>
      <div aria-hidden="true" className="mt-2 h-2 rounded-full bg-track">
        <div className="h-2 rounded-full" style={{ width: `${porcentaje}%`, background: color.fill }} />
      </div>
    </div>
  )
}
```

- [ ] **Step 6: Correr y ver pasar**

Run: `pnpm test src/ui && pnpm typecheck && pnpm lint`
Expected: PASS y sin errores de tipos ni de lint.

- [ ] **Step 7: Commit**

```bash
git add src/ui
git commit -m "feat: componentes base del tema Forja (Icon, Button, SectionPanel, StatCard, ResourceBar)"
```

---

### Task 12: Router y hoja de ejemplo en 3 tamaños

**Files:**
- Create: `src/app/router.tsx`, `src/app/routes/DemoHoja.tsx`, `src/app/routes/DemoHoja.test.tsx`, `playwright.config.ts`, `e2e/demo.spec.ts`
- Modify: `src/main.tsx` (usa el router)

**Interfaces:**
- Consumes: `calcularHoja`, `formatoAC`, `formatoBono`, `formatoNumero` (Task 6); `reminiscencia` (Task 3); `sebastianDemo`, `equipoDemo` (Task 6); componentes de la Task 11; `sectionColors` (Task 10).
- Produces: rutas `/` (Inicio) y `/demo/hoja` (DemoHoja); `router` exportado desde `src/app/router.tsx`.

- [ ] **Step 1: Escribir la prueba de la demo (falla)**

`src/app/routes/DemoHoja.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { DemoHoja } from './DemoHoja'

test('la hoja de ejemplo muestra a Sebastián calculado por el motor', () => {
  render(<DemoHoja />)
  expect(screen.getByRole('heading', { level: 1, name: 'Sebastián' })).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Fuerza', 'Destreza', 'Constitución', 'Inteligencia', 'Sabiduría', 'Apariencia',
  ])
  expect(screen.getByText('d20 + 9')).toBeInTheDocument()
  expect(screen.getByText('14 / 20')).toBeInTheDocument()
  expect(screen.getByText('17.750 / 23.000')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Secciones de la hoja' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sumar un veinte' })).toBeInTheDocument()
})
```

- [ ] **Step 2: Correr y ver fallar**

Run: `pnpm test src/app/routes/DemoHoja.test.tsx`
Expected: FAIL, no se resuelve `./DemoHoja`.

- [ ] **Step 3: Implementar la demo**

`src/app/routes/DemoHoja.tsx`:

```tsx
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
```

- [ ] **Step 4: Router y arranque definitivo**

`src/app/router.tsx`:

```tsx
import { createBrowserRouter } from 'react-router'
import { DemoHoja } from './routes/DemoHoja'
import { Inicio } from './routes/Inicio'

export const router = createBrowserRouter([
  { path: '/', element: <Inicio /> },
  { path: '/demo/hoja', element: <DemoHoja /> },
])
```

`src/main.tsx`:

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from './app/router'
import './index.css'

const raiz = document.getElementById('root')
if (!raiz) throw new Error('Falta el elemento #root')
createRoot(raiz).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
```

- [ ] **Step 5: Correr la prueba unitaria**

Run: `pnpm test src/app`
Expected: PASS (2 pruebas: Inicio y DemoHoja).

- [ ] **Step 6: Configurar Playwright y escribir el e2e**

`playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://localhost:4173',
    // En local usa el Chrome instalado; en CI, el Chromium que instala Playwright.
    ...(process.env.CI ? {} : { channel: 'chrome' }),
  },
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
```

`e2e/demo.spec.ts`:

```ts
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const tamanos = [
  { nombre: 'celular', width: 390, height: 844 },
  { nombre: 'tablet', width: 820, height: 1180 },
  { nombre: 'escritorio', width: 1440, height: 900 },
]

for (const t of tamanos) {
  test(`hoja de ejemplo en ${t.nombre}`, async ({ page }) => {
    await page.setViewportSize({ width: t.width, height: t.height })
    await page.goto('/demo/hoja')
    await expect(page.getByRole('heading', { level: 1, name: 'Sebastián' })).toBeVisible()
    await expect(page.getByText('d20 + 9')).toBeVisible()

    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(desborda, 'no debe haber scroll horizontal').toBe(false)

    const axe = await new AxeBuilder({ page }).analyze()
    const graves = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(graves.map((v) => `${v.id}: ${v.help}`)).toEqual([])

    await page.screenshot({ path: `e2e/__screens__/demo-${t.nombre}.png`, fullPage: true })
  })
}
```

- [ ] **Step 7: Correr el e2e**

Run: `pnpm e2e`
Expected: 3 pruebas pasan y quedan capturas en `e2e/__screens__/`. Abre las tres con el visor de imágenes y compáralas con `docs/design/forja.dc.html`. Si axe reporta un problema, corrige el componente señalado y vuelve a correr.

- [ ] **Step 8: Commit**

```bash
git add src/app src/main.tsx playwright.config.ts e2e/demo.spec.ts
git commit -m "feat: hoja de ejemplo Forja con e2e en celular, tablet y escritorio"
```

---

### Task 13: Integración continua y README

**Files:**
- Create: `.github/workflows/ci.yml`, `README.md` (reemplaza el de la plantilla)

**Interfaces:**
- Consumes: los scripts de `package.json` (Task 1).

- [ ] **Step 1: Workflow de CI**

`.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  verificar:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7

      # pnpm/setup instala pnpm y Node (sustituye a pnpm/action-setup + actions/setup-node),
      # restaura la caché del store y ejecuta `pnpm install --frozen-lockfile`
      # (require-lockfile falla si el lockfile no describe la instalación).
      - uses: pnpm/setup@v3
        with:
          version: 12
          runtime: node@26
          cache: true
          require-lockfile: true

      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm e2e
        env:
          CI: 'true'

      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: capturas
          path: e2e/__screens__
```

- [ ] **Step 2: README**

`README.md`:

````markdown
# Grimorio

Plataforma web para gestionar partidas de rol basadas en D&D: mesas, plantillas de reglas, glosarios del máster y hojas de personaje.

- Diseño: `docs/superpowers/specs/2026-12-09-plataforma-rol-design.md`
- Planes por fase: `docs/superpowers/plans/`
- Diseño visual de referencia (tema Forja): `docs/design/forja.dc.html`

## Requisitos

Node 26 LTS (mínimo 22.12) y pnpm 12 (u 11).

## Comandos

```bash
pnpm install      # dependencias
pnpm dev          # servidor de desarrollo (http://localhost:5173)
pnpm test         # pruebas unitarias y de base de datos (Vitest + PGlite)
pnpm e2e          # pruebas de punta a punta en 3 tamaños (Playwright + axe)
pnpm lint         # oxlint
pnpm typecheck    # TypeScript
pnpm build        # build de producción en dist/
```

## Estructura

- `src/domain/rules`: motor de reglas puro (bonificador, competencia, nivel, hoja calculada, validación).
- `src/domain/presets`: plantillas Reminiscencia y DnD 5e.
- `src/data`: interfaz `Db` y adaptador local con PGlite (mismas migraciones y RLS que Supabase).
- `supabase/migrations`: esquema SQL versionado.
- `src/ui`: tema Forja y componentes base.
- `src/app`: rutas y pantallas.
- `e2e`: pruebas de Playwright.

## Créditos

La plantilla DnD clásico usa contenido del System Reference Document 5.1 de Wizards of the Coast, bajo licencia CC-BY-4.0.
````

- [ ] **Step 3: Verificación completa local**

Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e`
Expected: todo en verde.

- [ ] **Step 4: Commit**

```bash
git add .github README.md
git commit -m "chore: CI en GitHub Actions y README"
```

---

## Hecho cuando

- `pnpm test` pasa con el caso de referencia del Excel (§9.2) y la matriz de RLS de perfiles.
- `pnpm e2e` pasa en 390, 820 y 1440 px, sin violaciones serias de axe y sin scroll horizontal.
- `pnpm build` genera `dist/` sin incluir PGlite (la demo no lo importa).
- El workflow de CI está en el repo, listo para cuando se suba a GitHub.

## Siguientes planes

Al terminar esta fase se escribe el plan de la **fase 1 · Cuentas**: adaptador de Supabase, auth simulado en modo local con buzón de desarrollo, registro con verificación de correo y celular, 2FA obligatorio con códigos de respaldo, login, recuperación, ajustes y pgTAP en CI. Después siguen las fases 2 a 5 de la spec §16, con un plan cada una.
