# Grimorio

Plataforma web para gestionar partidas de rol basadas en D&D, para celular, tablet y escritorio:

- **Mesas** con código e invitaciones.
- **Reglas configurables**: DnD clásico, Reminiscencia (la de tu Excel) o personalizadas.
- **Glosarios del máster**: habilidades, razas, ítems, NPC y notas.
- **Hojas de personaje** que el máster aprueba y que se actualizan en tiempo real, con el diseño de tu Excel.
- **En juego**: turnos con dado virtual justo, efectos temporales, estados, consumibles, habilidades que se usan con su tirada, dinero en varias denominaciones, intercambios, grupos y negocios.
- **Gobierno de la mesa**: varios másteres, mesa cerrada entre sesiones, reglas editables con aviso de impacto e historial con revertir.

Documentación:

- Qué hace cada fase y cómo verificarla: **[FASES.md](FASES.md)**.
- Despliegue en **Cloudflare Pages + Railway (Postgres)**: **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**.
- Diseño:
  - `docs/superpowers/specs/2026-12-09-plataforma-rol-design.md`;
  - migración de infraestructura: `docs/superpowers/specs/2026-12-10-migracion-railway-design.md`;
  - modificaciones (31 objetivos): `docs/superpowers/specs/2026-12-12-modificaciones-design.md` y su plan en `docs/superpowers/plans/2026-12-12-modificaciones.md`.

## Cómo está armado

```
Navegador ──► Cloudflare Pages (front) ──► /api/* (Pages Function) ──► Railway: API Node ──► Railway: Postgres
```

- **Front**: React + Vite, en Cloudflare Pages. Siempre habla con `/api` en su mismo origen. La sesión va en una cookie `httpOnly`: no hay claves ni tokens en el navegador.
- **API** (`server/`): Node + Hono, en Railway. Node ≥ 24 corre TypeScript directo, sin paso de compilación. Hace:
  - cuentas: registro, verificación por correo, 2FA opcional y recuperación;
  - consultas y RPC con las reglas RLS de Postgres;
  - imágenes: valida el tipo, decodifica y las guarda de nuevo como WebP desde los píxeles (con `sharp`);
  - avisos en vivo por SSE.
- **Base**: Postgres de Railway. Las migraciones de `db/migrations` se aplican solas en cada despliegue. Las imágenes (máx. 2 MB) también se guardan en Postgres.
- **Correo**: Resend, por HTTPS, porque Railway bloquea SMTP en los planes Free y Hobby.

## Requisitos

- **Node 26 LTS** (recomendado; mínimo Node 24).
- **pnpm 12** (recomendado) o pnpm 11.

No necesitas Docker ni instalar Postgres (aunque puedes usar el tuyo: ver abajo). El proyecto solo instala versiones publicadas hace más de 24 horas (`minimumReleaseAge` en `pnpm-workspace.yaml`).

## Arrancar en tu computador

```bash
pnpm install
pnpm dev          # front en http://localhost:5173 y API en http://localhost:8787
```

`pnpm dev` levanta la API y Vite juntos, y Vite reenvía `/api` a la API.

- **Base de datos**: un Postgres embebido (**PGlite**) guardado en `.data/`, con las mismas migraciones, permisos (RLS) y funciones que producción.
- **Correos**: no se envían. Llegan al **Buzón dev**, el botón de la cabecera o del pie de página. Ahí ves los códigos de 6 dígitos y el enlace de recuperación.
- **2FA**: es opcional y se activa en **Ajustes**. Escanea el QR con tu app autenticadora; el Buzón dev también muestra el código vigente de cada cuenta.
- **Máster y jugador a la vez**: usa dos navegadores, o una ventana normal y otra de incógnito.
- **Empezar de cero**: Buzón dev → **Borrar datos locales**, o borra la carpeta `.data/`.

### Con el Postgres de tu computador (opcional)

Si tienes PostgreSQL instalado (probado con 16 y 18; en Windows, el instalador de postgresql.org trae pgAdmin):

1. Crea una base vacía llamada `grimorio` (en pgAdmin: clic derecho en Databases → Create → Database…).
2. Copia `.env.local.example` como `.env.local` (`Copy-Item .env.local.example .env.local` en PowerShell) y pon tu clave en `DATABASE_URL`. Si la clave tiene `@`, `#`, `/`, `:` o `%`, escríbelos como `%40`, `%23`, `%2F`, `%3A` y `%25`.
3. `pnpm dev`. La terminal dice `base: Postgres` y la API aplica las migraciones sola.

`.env.local` no se sube a git y su clave nunca llega al front: Vite solo publica variables que empiezan por `VITE_`. Si la clave, la base o el puerto están mal, la API dice qué revisar; al corregir `.env.local` se reinicia sola. Sin `.env.local`, vuelve a PGlite.

Las e2e también pueden correr contra tu Postgres con una base vacía: `$env:DATABASE_URL="postgresql://postgres:TU_CLAVE@localhost:5432/grimorio_e2e"; pnpm e2e`.

## Comandos

```bash
pnpm dev          # API + front en modo desarrollo (con recarga al editar)
pnpm preview      # compila el front y lo sirve junto con la API en http://localhost:4173
pnpm test         # pruebas: motor de reglas, componentes y API completa (cuentas, RLS, RPC, archivos, tiempo real)
pnpm e2e          # 13 pruebas de punta a punta en celular, tablet y escritorio, con axe (accesibilidad)
pnpm lint         # oxlint
pnpm typecheck    # TypeScript (front, API y pruebas)
pnpm build        # front de producción en dist/
pnpm start        # la API como en Railway (necesita las variables de .env.example)
pnpm migrar       # aplica las migraciones a DATABASE_URL (Railway lo hace en cada despliegue)
```

`pnpm e2e` usa tu Google Chrome. Si no lo tienes, instala el navegador de Playwright con `pnpm exec playwright install chromium` y corre `CI=true pnpm e2e`.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/domain` | Motor de reglas puro (bonificador, competencia, nivel, hoja calculada, validación, efectos, turnos, moneda, habilidades, configuración v2 y su migración) y presets |
| `src/data` | Interfaces `Db`, `AuthPort` y `StoragePort`, y el adaptador HTTP que habla con la API |
| `src/features/auth` | Registro, verificación del correo, 2FA, recuperación y ajustes |
| `src/features/mesas`, `src/features/mesa` | Tus mesas, invitaciones, miembros y la estructura de la mesa |
| `src/features/plantillas` | Asistente de reglas de 13 pasos (con categorías, estados alterados y moneda) |
| `src/features/glosarios` | Glosarios del máster, entregar, dar XP, misiones y panel |
| `src/features/personaje` | Creación, aprobación, hoja con pestañas (General y Equipamiento como el Excel) y compañeros |
| `src/features/efectos`, `turnos`, `intercambios`, `dinero`, `grupos`, `negocios` | Motor de efectos y «Aplicar efecto», turnos, intercambios, dinero, grupos y negocios |
| `src/ui` | Tema Forja, componentes accesibles y animaciones con GSAP |
| `server/src` | API: configuración, base (pg y PGlite), migrador, cuentas, datos, archivos, tiempo real y Buzón dev |
| `server/test` | Pruebas de la API (PGlite, o un Postgres real con `TEST_DATABASE_URL`) |
| `db/migrations` | Esquema SQL versionado: roles, cuentas, archivos, tablas del juego, RLS, RPC y avisos |
| `functions/api` | Pages Function que reenvía `/api/*` a Railway con el secreto compartido |
| `.railway/railway.ts` | Infraestructura de Railway como código (API + Postgres) |
| `e2e` | Pruebas de Playwright |
| `.github/workflows` | CI, despliegue del front y backup |

## Versiones (revisadas el 10 de diciembre de 2026)

| Pieza | Versión |
| --- | --- |
| React / React DOM | 19.3.1 |
| Vite | 8.4.2 (con `@vitejs/plugin-react` 6.3.1) |
| TypeScript | 7.0.2 |
| React Router | 8.5.3 |
| TanStack Query | 5.108.7 |
| Tailwind CSS | 4.3.5 |
| GSAP / @gsap/react | 3.15.1 / 2.1.2 |
| Zod | 4.6.7 |
| Hono / @hono/node-server | 5.0.0 / 2.1.11 |
| pg (node-postgres) | 8.23.1 |
| PGlite | 0.6.3 |
| otpauth | 9.6.0 |
| railway (SDK de IaC) | 3.21.0 |
| Vitest | 5.1.2 (con jsdom 31.0.1) |
| Playwright | 1.65.2 (con `@axe-core/playwright` 4.14.1) |
| oxlint | 1.97.0 |
| sharp | 0.35.6 |

Para buscar versiones nuevas: `pnpm outdated`. Para subirlas respetando la regla de 24 h: `pnpm update --latest`.

## Créditos

La plantilla DnD clásico usa contenido del System Reference Document 5.1 de Wizards of the Coast, bajo licencia CC-BY-4.0. Tipografías Literata y Nunito (SIL OFL). Los íconos son originales.
