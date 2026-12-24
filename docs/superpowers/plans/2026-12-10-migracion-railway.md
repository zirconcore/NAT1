# Migración a Railway: plan de implementación

> **Para agentes:** se ejecuta en esta sesión con superpowers:executing-plans. Los pasos usan casillas.

**Objetivo:** cambiar Supabase por una API Node propia en Railway con Postgres, sin celular, con
el 2FA opcional, y mantener todas las pantallas de juego funcionando igual.

**Arquitectura:** Hono sobre `@hono/node-server`. Usa `pg` en producción y PGlite en
desarrollo y pruebas, detrás de la misma interfaz `Base`. RLS y RPC siguen en SQL. El front pasa
a tener un único adaptador HTTP.

**Stack:** Node ≥ 24 (TypeScript nativo por *type stripping*), Hono, pg, PGlite, otpauth, Resend
(HTTP), React 19 y Vite 8.

**Spec:** `docs/superpowers/specs/2026-12-10-migracion-railway-design.md`

## Restricciones globales

- Sin Docker ni Supabase en ningún archivo del repo.
- El código del servidor solo usa sintaxis borrable (`erasableSyntaxOnly`) e importa con la
  extensión `.ts`. Del front solo toma tipos (`import type`).
- La cookie de sesión nunca es legible desde JS. La API nunca confía en una petición sin
  `X-Proxy-Secret` en producción.
- pnpm respeta `minimumReleaseAge: 1440`.
- Los mensajes de error siguen siendo claves que `src/lib/errors.ts` traduce.

---

### Tarea 1: base de datos

**Archivos:** mover `supabase/migrations/*.sql` → `db/migrations/0001…0005`; crear
`db/migrations/0000_plataforma.sql` y `0006_tiempo_real.sql`; borrar `supabase/`.

- [ ] `0000`: roles `anon` y `authenticated`; esquemas `auth`, `storage` y `app_meta`;
  `auth.users(id, email citext unique, password_hash, email_confirmed_at, signup_meta jsonb,
  created_at)`, `auth.sessions`, `auth.mfa_factors(+last_step)` y `auth.codes`; `auth.uid()`
  lee `app.user_id`; `storage.buckets`, `storage.objects(data bytea)` y `storage.foldername`.
- [ ] En 0001–0005: quitar `is_aal2()` de las políticas, renombrar `require_aal2` →
  `require_user`, quitar `service_role` y los envoltorios `if to_regclass(...)`, y quitar
  `raw_user_meta_data` → `signup_meta`. Quitar también la publicación `supabase_realtime`.
- [ ] `0006`: la función `app_meta.avisar_cambio()` resuelve `mesa_id` y `user_id` de la fila
  (directo o vía `items`, `missions` o `characters`) y se agrega un trigger a cada tabla de
  `public`.
- [ ] Verificación: las migraciones corren en PGlite y no queda `is_aal2` (con `grep`).

### Tarea 2: servidor

**Archivos:** `server/src/{index,dev,config,app}.ts`, `server/src/db/{base,pg,pglite,migrar,sql}.ts`,
`server/src/auth/{claves,sesiones,codigos,totp,rutas,limites}.ts`, `server/src/correo/{enviar,plantillas}.ts`,
`server/src/rutas/{datos,archivos,tiempo-real,dev}.ts`, `server/test/*.test.ts`, `tsconfig.server.json`.

**Interfaces:**
- `Base = { query<T>(sql, params?): Promise<T[]>; tx<T>(fn: (q: Consulta) => Promise<T>): Promise<T>; escuchar(canal, cb): Promise<() => Promise<void>>; cerrar(): Promise<void> }`
- `crearApp(opts: { base: Base; config: Config; correo: Correo }): Hono`
- Rutas: `GET /api/salud`, `/api/auth/*` (sesion, registro, verificar-correo, reenviar-correo,
  entrar, 2fa/desafio, 2fa/respaldo, 2fa/inscribir, 2fa/confirmar, 2fa/factores,
  2fa/factores/:id, 2fa/desactivar, recuperar, recuperar/abrir, clave, correo,
  correo/confirmar, salir, cuenta), `POST /api/db`, `GET|PUT|DELETE /api/archivos/:bucket/*`,
  `GET /api/tiempo-real`, `/api/dev/*`.
- [ ] Pasar a pruebas del servidor `cuentas`, `mesas`, `juego` y `pglite-db`, con los
  escenarios de 2FA opcional, sin celular y con contraseña actual en las acciones sensibles.
- [ ] Verificación: `pnpm test` en verde.

### Tarea 3: front

**Archivos:** `src/data/http/backend-http.ts` (+ prueba), `src/data/backend.ts`, `src/main.tsx`,
`src/app/{backend-context,layouts,router,DevPanel}.tsx`, `src/features/auth/*`, `src/lib/errors.ts`,
`vite.config.ts`, `src/env.d.ts`; borrar `src/data/local`, `src/data/supabase`,
`backend-impl*.ts`, `paises.ts` y `src/test/local-helpers.ts`.

- [ ] `Session = { user: { id, email, emailConfirmed }, mfaPending, hasTotp, recovery }`.
- [ ] `destinoSesion`: sin sesión → `/entrar`; con recuperación → `/restablecer`; con correo
  sin verificar → `/verificar-correo`; con 2FA pendiente → `/2fa`.
- [ ] Registro sin celular; Ajustes con la sección 2FA (activar o desactivar) y la contraseña
  actual en correo, contraseña y borrado.
- [ ] Verificación: typecheck, lint y pruebas.

### Tarea 4: despliegue

**Archivos:** `functions/api/[[ruta]].ts` (+ prueba), `railway.json`, `.github/workflows/*`,
`.env.example`, `scripts/dev.mjs`, `package.json`, `playwright.config.ts`.

- [ ] Verificación: prueba unitaria del proxy, `pnpm build` y `pnpm e2e` en los 3 tamaños.

### Tarea 5: documentación y entrega

- [ ] `README.md`, `FASES.md`, `docs/DESPLIEGUE.md` y el doc de Claude "local + despliegue".
- [ ] Zip sin `node_modules` ni artefactos.
