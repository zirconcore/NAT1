# Migración a Cloudflare Pages + Railway + Postgres

Fecha: 2026-12-10 · Estado: aprobado por el usuario · Reemplaza las partes de infraestructura de
`2026-12-09-plataforma-rol-design.md` (§3 cuentas, §4.5 archivos, §7 seguridad, §10 despliegue).
Las reglas del juego, las pantallas de mesa y el modelo de datos del juego no cambian.

## 1. Decisiones

| Tema | Antes | Ahora |
| --- | --- | --- |
| Front | Cloudflare Pages | Cloudflare Pages (igual) + una Pages Function `/api/*` |
| Backend | Supabase (Auth, PostgREST, Realtime, Storage, Edge Functions) | Servidor Node propio (Hono) en Railway |
| Base | Postgres de Supabase | Postgres de Railway |
| Imágenes | Supabase Storage | Tabla `storage.objects` en Postgres (bytea, máx. 2 MB) |
| Correo | SMTP de Supabase | Resend por API HTTPS (Railway bloquea SMTP en Free y Hobby) |
| Celular | Obligatorio y verificado por SMS | Eliminado por completo |
| 2FA | Obligatorio al registrarse | Opcional: se activa y se quita desde Ajustes |
| Local | PGlite en el navegador o Supabase CLI en Docker | `pnpm dev`: Vite + API con PGlite en disco; sin Docker |
| Costo | US$0 | Railway Hobby, unos US$5/mes; Cloudflare y Resend gratis a esta escala |

## 2. Arquitectura

```
Navegador ──► Cloudflare Pages (dist/) ──► /api/* Pages Function ──► Railway: API Node (Hono)
                                              (agrega X-Proxy-Secret)        │
                                                                             ▼
                                                                   Railway: Postgres
```

- Front y API comparten origen gracias a la Pages Function: la sesión viaja en una cookie
  `httpOnly`, `SameSite=Lax`, `Secure` (`__Host-` en producción). No hay CORS.
- La API rechaza cualquier petición sin `X-Proxy-Secret` correcto (salvo `/api/salud`), así nadie
  la usa saltándose Cloudflare. La IP del cliente llega en `X-Forwarded-For` desde la función.
- Tiempo real: Server-Sent Events en `/api/tiempo-real`. Un trigger en cada tabla del juego hace
  `pg_notify` con tabla, operación, id, `mesa_id` y `user_id`. La API escucha con `LISTEN` y
  reenvía cada aviso solo a quien es miembro de esa mesa o es el usuario afectado. El front
  invalida las consultas de esa tabla, como antes.

## 3. Datos y seguridad

- Las migraciones viven en `db/migrations/*.sql` y las aplica `server/src/db/migrar.ts`
  (tabla `app_meta.migraciones`). Railway las corre como *pre-deploy command*.
- `0000_plataforma.sql` crea lo que antes daba Supabase: roles `anon` y `authenticated`,
  esquema `auth` (`users`, `sessions`, `mfa_factors`, `codes`) y esquema `storage`
  (`buckets`, `objects` con `data bytea`), además de `auth.uid()` y `storage.foldername()`.
- Cada petición de datos corre en una transacción con `set local role authenticated` y
  `set_config('app.user_id', …, true)`: las políticas RLS y las RPC existentes siguen siendo la
  única fuente de permisos. `statement_timeout` de 10 s por petición.
- Sin 2FA obligatorio desaparecen `is_aal2()` y `require_aal2()`: las políticas solo exigen sesión
  (`to authenticated`) y las RPC usan `require_user()`. La API nunca entrega una sesión completa
  hasta pasar el código TOTP cuando la cuenta lo tiene activo.
- `/api/db` acepta `select | insert | update | delete | rpc` sobre tablas y funciones de
  `public`, con identificadores validados (`^[a-z_][a-z0-9_]*$`) y parámetros siempre ligados.
  Sin sesión completa solo se permite la RPC `nick_available`.

## 4. Cuentas

- Registro: nombre, apellido, nick, correo, contraseña (mín. 10) y aceptar la política de datos.
  Llega un código de 6 dígitos al correo; al verificarlo se abre la sesión y se entra al juego.
- Contraseñas con `scrypt` de `node:crypto` (N=2^15, r=8, p=1, sal de 16 bytes).
- Sesiones: token aleatorio de 32 bytes en la cookie; en la base solo su SHA-256. Etapas:
  `full` (30 días, se renueva con el uso), `mfa` (10 min, tras la contraseña si hay 2FA) y
  `recovery` (30 min, desde el enlace de recuperación).
- Códigos de correo: 6 dígitos guardados como SHA-256, vencen en 1 hora, máximo 5 intentos.
  Enlace de recuperación: token de 32 bytes, un uso, 1 hora.
- 2FA desde Ajustes: QR + código → se guardan 8 códigos de respaldo (bcrypt de pgcrypto, como
  antes). Se puede agregar otro autenticador, regenerar códigos o desactivar el 2FA con un
  código vigente. Un TOTP ya usado no se acepta otra vez (se guarda el último paso de 30 s).
- Login con 2FA: contraseña → sesión `mfa` → TOTP o código de respaldo → `full`. Usar un código
  de respaldo desactiva el 2FA y lo avisa; se puede activar de nuevo en Ajustes.
- Cambiar correo, cambiar contraseña y borrar la cuenta piden la contraseña actual. Cambiar la
  contraseña cierra las demás sesiones.
- Límites por IP y por correo (en memoria, una sola instancia): login 10/15 min, registro y
  envíos de correo 5/15 min, verificación de códigos 10/15 min. Respuesta `RATE_LIMITED`.

## 5. Archivos

- `PUT /api/archivos/:bucket/*` sube (máx. 2 MB, WebP/PNG/JPEG) y `GET` sirve con `ETag` y
  `Cache-Control: private, no-cache`. `DELETE` borra. Todo pasa por las políticas RLS de
  `storage.objects`, que se conservan.
- Borrar la cuenta borra también sus objetos (`owner = usuario`).

## 6. Desarrollo local y pruebas

- `pnpm dev` arranca la API (`node --watch server/src/dev.ts`, PGlite en `.data/`) y Vite, que
  reenvía `/api` a la API. Los correos van al **Buzón dev** (memoria del servidor) y el panel
  también muestra los códigos TOTP vigentes; ambos solo existen con `DEV_TOOLS=1`, que la API
  rechaza si `NODE_ENV=production`.
- Pruebas del servidor: Vitest en Node con PGlite en memoria; el cliente es el mismo adaptador
  HTTP del front con un `fetch` que guarda cookies y llama a `app.request`.
- E2E: Playwright contra `node server/src/index.ts` sirviendo `dist/` con PGlite en memoria.

## 7. Despliegue

- **Railway**: servicio `api` desde el repo (Railpack detecta Node y pnpm, sin Dockerfile) con
  `railway.json`: inicio `node server/src/index.ts`, pre-deploy `node server/src/db/migrar.ts`,
  chequeo `/api/salud`. Servicio Postgres de Railway; `DATABASE_URL` por referencia de variable.
  Variables: `PROXY_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`.
- **Cloudflare Pages**: `pnpm build` → `dist/`, carpeta `functions/` con el proxy. Variables
  de la función: `API_ORIGIN` y `PROXY_SECRET`.
- **GitHub Actions**: `ci.yml` (lint, tipos, pruebas, e2e, build), `deploy.yml` (Pages por
  wrangler; Railway despliega solo desde GitHub con "Wait for CI"), `backup.yml` (`pg_dump`
  semanal cifrado con GPG). Se borran `keepalive.yml` y todo lo de Supabase.

## 8. Lo que se elimina

`supabase/` (config, migraciones, plantillas, Edge Functions), `src/data/local/`,
`src/data/supabase/`, `backend-impl*.ts`, `.env.supabase-local.example`, `@supabase/supabase-js`,
el celular (`paises.ts`, pantallas, columnas, pruebas) y las rutas `/verificar-celular` y
`/2fa/configurar`.
