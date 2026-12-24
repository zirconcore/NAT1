# Grimorio — Plataforma de gestión de partidas de rol · Documento de diseño

> **Actualización del 10 de diciembre de 2026:** la infraestructura cambió a Cloudflare Pages + Railway + Postgres, sin celular y con 2FA opcional. Donde este documento hable de Supabase, del celular o del 2FA obligatorio, manda `2026-12-10-migracion-railway-design.md`.

- **Fecha:** 2026-12-09
- **Estado:** aprobado por secciones en el chat de diseño; pendiente de revisión final del documento
- **Nombre de trabajo:** "Grimorio" (provisional, se puede cambiar)
- **Fuentes:** `docs/reference/requerimientos.txt` (requerimientos originales) y `docs/reference/PLANTILLA_HOJA_DE_PERSONAJE.xlsx` (plantilla Reminiscencia)

---

## 1. Resumen

Una aplicación web responsive (celular, tablet y escritorio) para gestionar partidas de rol basadas en D&D. Un usuario crea una **mesa** y queda como **máster**. Los demás entran con un código único o por invitación y quedan como **jugadores**. El máster configura las reglas de la mesa a partir de una **plantilla** (DnD clásico, Reminiscencia o personalizada), mantiene sus **glosarios** (habilidades, razas, NPC, ítems, notas) y entrega ítems, habilidades y experiencia. Cada jugador crea su personaje, el máster lo aprueba y desde entonces el jugador lleva su hoja en pestañas. Todo se sincroniza en tiempo real.

### Objetivos
1. Cuentas seguras: verificación de correo y celular, 2FA obligatorio y recuperación solo por correo y solo para el propio dueño.
2. Un motor de reglas configurable que reproduce exactamente la plantilla del Excel y la de D&D 5e.
3. Una UX clara y accesible (WCAG 2.2 AA) en los tres tamaños de pantalla, con la estética oscura "Forja" (§11).
4. Costo mensual de $0 para un grupo de menos de 50 personas, y crecimiento posible pagando el plan, sin reescribir código.

### Fuera de alcance (v1)
- Tirador de dados, mapas, chat, voz y videollamada.
- Reparto automático de puntos al subir de nivel (el máster edita los puntos base si sus reglas lo piden).
- Modo offline y modo claro (el tema Forja es oscuro; un modo claro se puede derivar después de los tokens).
- Varios idiomas (solo español; los textos quedan centralizados para traducirlos después).
- Revelar NPC a los jugadores, transferir la mesa a otro máster, invitar por correo a personas sin cuenta y notificaciones por email de eventos de juego.
- Login con nick (solo correo, para no exponer a qué correo corresponde cada nick).

---

## 2. Decisiones tomadas en el diseño

| Tema | Decisión |
|---|---|
| Alcance | Spec global e implementación por fases (0–5) |
| Escala y presupuesto | Menos de 50 usuarios, $0 al mes |
| Backend | **Supabase Free** (Postgres + RLS + Auth + Storage + Realtime) y **Cloudflare Pages** para el frontend |
| SMS | Solo una vez, al registrarse, para verificar el celular (Twilio, costo por mensaje) |
| 2FA | **Obligatorio**, con app autenticadora (TOTP, gratis) y 8 códigos de respaldo |
| Permisos en partida | Reparto por tipo: el jugador maneja el día a día y el máster lo estructural (§7) |
| Plantilla DnD clásico | Fiel a 5e: 6 características, sin secundarias de puntos y las 18 habilidades + 6 salvaciones como "habilidades secundarias" |
| Estilo visual | **Forja** (opción 9 del lienzo de diseño): carbón cálido, **un color por estadística principal** y por sección, Literata + Nunito. Se eligió entre 10 propuestas; referencia en `docs/design/forja.dc.html` |
| Raza del jugador | La elige el jugador al crear el personaje; sus estadísticas precargan los puntos como sugerencia |
| XP incremental | Valores de **XP total acumulada** por nivel, como en el Excel |
| Entorno de desarrollo | Simulado ahora (PGlite + modo local) y real después (staging de Supabase y CI) |

---

## 3. Arquitectura

```
Navegador (React SPA)
 ├─ Capa de datos (src/data) ── adaptador "supabase" (producción) | adaptador "local" (desarrollo y pruebas)
 │
 ├─ Supabase Auth ─ correo+contraseña, código por correo, código por SMS (Twilio), TOTP
 ├─ Postgres + RLS ─ tablas, vistas y funciones RPC; toda regla de acceso vive en la base
 ├─ Realtime ─ cambios de personajes, holdings, eventos e invitaciones
 ├─ Storage ─ avatars, portraits, mesa-assets (WebP comprimido en el navegador)
 └─ Edge Function (una sola): redeem-recovery-code
Cloudflare Pages: sirve el build estático, con cabeceras de seguridad (_headers)
GitHub Actions: CI, migraciones, deploy, ping diario anti-pausa y backup semanal
```

### Stack del frontend
- React 19, Vite, TypeScript estricto y pnpm.
- React Router para las rutas; TanStack Query para el estado del servidor, que Realtime invalida.
- React Hook Form + Zod para formularios. Zod también valida el JSON de configuración de las plantillas.
- Radix UI como primitivas accesibles; Tailwind CSS v4 con los tokens del tema.
- GSAP con `@gsap/react` (`useGSAP`) y los plugins Flip y DrawSVG; `gsap.matchMedia` para "reducir movimiento".
- `otpauth` para TOTP (solo en el modo local); `browser-image-compression` para pasar a WebP.
- Fuentes alojadas en la app con `@fontsource` (Literata variable y Nunito).

### Estructura de carpetas
```
src/
  app/            rutas, layouts, proveedores, error boundaries
  features/
    auth/         registro, login, verificación, 2FA, recuperación, ajustes
    mesas/        listado, crear, unirse, invitaciones, miembros
    plantillas/   asistente de configuración, presets, plantillas guardadas
    glosarios/    habilidades, razas, ítems, NPC, relaciones, notas, entregas, XP
    personaje/    creación, aprobación, hoja y pestañas
  domain/rules/   motor de reglas puro (sin React ni Supabase)
  domain/presets/ configuración de Reminiscencia, DnD 5e y la base de la personalizada
  data/           puertos tipados + adaptadores (supabase, local)
  ui/             componentes del tema (botones, campos, tarjetas, pestañas, íconos)
  lib/            errores, formato, imágenes, utilidades
supabase/
  migrations/     SQL versionado (esquema, RLS, RPC, triggers, storage)
  functions/redeem-recovery-code/
  tests/          pgTAP
  seed.sql        datos de ejemplo para staging y local
e2e/              Playwright
docs/
```

### Principio de la capa de datos
Los componentes nunca llaman a Supabase directamente. Usan puertos por feature (p. ej. `mesas.create(nombre)`, `personaje.ajustarRecurso(id, 'vida', -3)`), construidos sobre una interfaz mínima `Db`:

```ts
interface Db {
  select<T>(table: string, q?: { eq?: Record<string, unknown>; in?: Record<string, unknown[]>; order?: [string, 'asc'|'desc'][]; limit?: number; columns?: string }): Promise<T[]>
  insert<T>(table: string, rows: object | object[]): Promise<T[]>
  update<T>(table: string, match: Record<string, unknown>, patch: object): Promise<T[]>
  remove(table: string, match: Record<string, unknown>): Promise<void>
  rpc<T>(fn: string, args?: object): Promise<T>
  subscribe(channel: { table: string; filter?: string }, cb: (change: Change) => void): () => void
}
interface AuthPort { /* signUp, verifyEmailOtp, sendPhoneOtp, verifyPhoneOtp, signIn, mfaEnroll, mfaChallengeVerify, resetPassword, updatePassword, signOut, onChange */ }
interface StoragePort { upload(bucket, path, blob): Promise<string>; url(bucket, path): Promise<string>; remove(bucket, path) }
```

- **Adaptador `supabase`:** traduce a `supabase-js` (`from().select().eq()`, `.rpc()`, canales de Realtime y `auth.*`).
- **Adaptador `local`:** ejecuta **las mismas migraciones SQL** sobre **PGlite** (Postgres en WebAssembly) con un esquema `auth` mínimo (`auth.users`, `auth.uid()`, `auth.jwt()` leídos de `request.jwt.claims`). Cada consulta corre como rol `authenticated` con los claims del usuario simulado, así que **RLS, triggers y RPC se comportan igual que en producción**.
  - El correo y el SMS se simulan con un "buzón de desarrollo" visible en pantalla.
  - TOTP se verifica de verdad con `otpauth`.
  - Realtime se emula con un bus de eventos en memoria.
  - Storage guarda en IndexedDB.
- `VITE_BACKEND=local|supabase` elige el adaptador con importación dinámica. El adaptador local **no entra** en el build de producción.

---

## 4. Modelo de datos

Todas las tablas tienen `id uuid pk default gen_random_uuid()`, `created_at` y `updated_at` (salvo que se indique otra cosa). `mesa_id` siempre lleva `on delete cascade`.

### 4.1 Cuentas
- **`profiles`**: `id` (= `auth.users.id`), `first_name`, `last_name`, `nickname` (`citext unique`, 3–20 caracteres `[a-zA-Z0-9_]`), `avatar_path`, `accepted_privacy_at`. El correo, el celular y su verificación viven en `auth.users`.
- **`mfa_recovery_codes`**: `user_id`, `code_hash` (`crypt()` de pgcrypto), `used_at`. Los genera la RPC `generate_recovery_codes()`: exige AAL2, borra los anteriores y devuelve 8 códigos en claro una sola vez.

### 4.2 Plantillas y mesas
- **`templates`**: `owner_id` (null para las del sistema), `name`, `base` (`dnd5e|reminiscencia|custom`), `config jsonb` (§8; lo valida Zod en el cliente y una función plpgsql `validate_config(jsonb)` dentro de las RPC, que revisa claves obligatorias, rangos, 2 secundarias por principal y claves únicas), `config_version int`.
- **`mesas`**: `name`, `code` (`char(6) unique`, alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789` y formato visible `K7Q-XM2`), `master_id`, `template_id` (de dónde salió), `config jsonb` (**copia congelada**), `setup_completed_at`, `config_locked_at` (se fija al aprobar el primer personaje).
- **`mesa_members`**: `mesa_id`, `user_id`, `role` (`master|player`), `joined_at`; pk (`mesa_id`, `user_id`).
- **`invitations`**: `mesa_id`, `invited_user_id`, `invited_by`, `status` (`pending|accepted|declined|revoked`), con unicidad parcial para una sola invitación pendiente por persona y mesa.

### 4.3 Glosarios del máster
- **`skills`**: `mesa_id`, `name`, `description`, `cost_amount int null`, `cost_resource text null` (clave de recurso de la configuración, u `otro`), `cost_note text`.
- **`races`**: `mesa_id`, `name`, `description`, `stats jsonb null` (`{statKey: puntos}`), `image_path`.
- **`items`**: `mesa_id`, `name`, `image_path`, `tier` (clave de tier de la configuración), `description`, `effects text`, `slot` (clave de ranura o null si no se equipa), `weight numeric(8,2) default 0`, `modifiers jsonb` (`[{target, value}]`; ver §8.3).
- **`item_skills`**: `item_id`, `skill_id` (habilidades que otorga el ítem mientras está **equipado**).
- **`npcs`**: `mesa_id`, `photo_path`, `name`, `description`, `history`, `race_id null`, `level int`, `stats jsonb` (puntos base), `known_info text`.
- **`relationships`**: `mesa_id`; origen (`from_character_id` o `from_npc_id`, exactamente uno); destino (`to_character_id`, `to_npc_id` o `to_name` libre, exactamente uno); `affinity` (`amistad|neutral|enemistad`); `note`. Sirve para los "conocidos" de personajes y NPC.
- **`notes`**: `mesa_id`, `author_id`, `character_id null`, `title`, `body` (markdown). Sin `character_id` es una nota privada del máster; con `character_id` es la pestaña "Información" de ese personaje.

### 4.4 Personajes
- **`characters`**: `mesa_id`, `user_id`, `race_id null`, `name`, `nickname null`, `title null`, `age`, `height numeric(4,2)`, `portrait_path`, `status` (`draft|pending_review|changes_requested|approved`), `review_comment`, `submitted_at`, `approved_at`, `base_stats jsonb` (`{statKey: puntos}` para principales y secundarias), `resource_overrides jsonb` (máximos ajustados por el máster), `resource_spent jsonb` (`{vida: 3, mana: 0, cordura: 0}`), `buffs jsonb` (`{target: valor}`), `archived_at null` (se fija al expulsar al jugador; el personaje se oculta, pero el máster lo puede consultar). Unicidad: un personaje activo por (`mesa_id`, `user_id`), con un índice único parcial `where archived_at is null`.
- **`xp_entries`**: `character_id null`, `npc_id null`, `amount int`, `reason`, `granted_by`. El total es la suma; el nivel se calcula.
- **`holdings`**: `mesa_id`; dueño (`character_id` o `npc_id`); `item_id null` (null = objeto suelto del jugador); `custom_name`, `custom_description`, `custom_weight` (solo para los sueltos); `quantity int > 0`; `location` (`inventario|baul|equipado`); `slot null` (obligatorio si está equipado y único por dueño y ranura).
- **`character_skills`**: `character_id` (o `npc_id`), `skill_id`, `dice_bonus int`, `enchantment text`, `twenties int default 0`, `granted_by`. "Lista para mejorar" no se guarda: la calcula el motor (`twenties ≥ modules.skillImprovement.twentiesNeeded`) y `add_twenty` emite el evento al cruzar el umbral.
- **`secondary_skills`**: `character_id` (o `npc_id`), `key null` (si viene del preset), `name`, `stat_key null`, `proficient bool`, `extra_bonus int`.
- **`weaknesses`**: `character_id`, `text`.
- **`missions`**: `mesa_id`, `name`, `description`, `reward`, `deadline text`; **`mission_assignments`**: `mission_id`, `character_id`, `status` (`pendiente|completada|incumplida`).
- **`business_entries`**: `character_id`, `amount int`, `note`. La comisión y la ganancia se calculan con el % de la configuración.
- **`events`**: `mesa_id`, `actor_id`, `recipient_id null`, `kind` (`grant|xp|approval|changes_requested|level_up|invitation|member_joined|skill_ready`), `payload jsonb`, `read_at`. Es a la vez el registro de la mesa y las notificaciones personales.

### 4.5 Storage
- **`avatars/{user_id}/…`**: solo el dueño escribe; lo leen los miembros de las mesas que comparte.
- **`portraits/{mesa_id}/{character_id}/…`**: escriben el dueño del personaje y el máster; leen los miembros.
- **`mesa-assets/{mesa_id}/{items|races|npcs}/…`**: escribe el máster. Lee el máster; los jugadores leen `items/` y `races/` (nombres de archivo UUID). `npcs/` es solo para el máster.
- **Límites:** 2 MB por archivo y tipos `image/webp|png|jpeg`. El cliente convierte a WebP (máx. 1024 px y calidad 0,82).

---

## 5. RPC (lógica de negocio en la base)

Todas son `security definer`, con `set search_path = ''`, y validan `auth.uid()`, la pertenencia a la mesa, el rol y `aal2`. Los errores se lanzan con `raise exception using errcode = 'P0001', message = '<CLAVE>'` y el cliente los traduce (§12).

| RPC | Quién | Qué hace |
|---|---|---|
| `nick_available(nick)` | anónimo | `true/false`, con límite de frecuencia por IP en Auth |
| `create_mesa(name)` | usuario | crea la mesa y el miembro máster, genera el código y devuelve `{id, code}` |
| `regenerate_code(mesa)` | máster | genera un código nuevo |
| `join_mesa_by_code(code)` | usuario | lo agrega como jugador; error `CODE_NOT_FOUND` o `ALREADY_MEMBER` |
| `invite_player(mesa, nick_or_email)` | máster | crea la invitación y su evento; máximo 20 por hora y por máster; error `USER_NOT_FOUND` |
| `respond_invitation(id, accept)` | invitado | acepta (lo agrega como jugador) o rechaza |
| `remove_member(mesa, user)` | máster | expulsa; fija `archived_at` en su personaje |
| `complete_setup(mesa, config, save_as)` | máster | valida la configuración, la copia a la mesa, marca `setup_completed_at` y, si `save_as` no es nulo, crea una plantilla del usuario |
| `update_config(mesa, config)` | máster | solo mientras `config_locked_at` sea null |
| `submit_character(id)` | dueño | valida los puntos (§9.3) y pasa a `pending_review` |
| `review_character(id, approve, comment)` | máster | aprueba (y fija `config_locked_at` si es el primero) o pide cambios |
| `grant(mesa, recipients[], items[{item, qty}], skills[])` | máster | atómico: suma cantidades a los holdings en inventario o los crea, crea `character_skills` y emite eventos |
| `revoke_holding(id, qty)` | máster | quita ítems |
| `award_xp(mesa, targets[], amount, reason)` | máster | crea `xp_entries` y emite `xp` (y `level_up` si se cruza un umbral) |
| `adjust_resource(character, key, delta)` | dueño o máster | suma atómicamente a `resource_spent[key]`; el gasto nunca baja de 0 (el recurso actual sí puede quedar negativo, y la UI lo muestra) |
| `add_twenty(character_skill)` | dueño o máster | incrementa; emite `skill_ready` al llegar al umbral |
| `improve_skill(character_skill, dice_bonus, description?)` | máster | aplica la mejora y reinicia `twenties` |
| `move_holding(id, location, slot?)` | dueño o máster | mueve entre inventario, baúl y equipado; valida que la ranura coincida con `items.slot` y que esté libre (o intercambia) |
| `generate_recovery_codes()` | usuario aal2 | §4.1 |

**Edge Function `redeem-recovery-code`:** recibe el JWT del usuario (sesión AAL1 tras usar la contraseña) y un código. Compara el código con los hashes y lo marca como usado. Con la service role borra los factores TOTP del usuario. Responde "re-inscribe tu 2FA", y la app obliga a inscribirlo antes de continuar.

**Triggers**
- `characters_guard`: si quien actualiza no es el máster, rechaza cambios en `base_stats` (salvo en `draft` o `changes_requested`), `resource_overrides`, `status`, `review_comment`, `approved_at` y `archived_at`. Las RPC que deben cambiar esos campos en nombre del jugador (p. ej. `submit_character`) fijan antes `set_config('app.via_rpc', 'on', true)`, que el trigger respeta. Ese ajuste solo dura la transacción y el cliente no lo puede fijar desde PostgREST.
- `updated_at` automático.
- Bloqueo de la configuración de la mesa si `config_locked_at` no es null.

---

## 6. Autenticación y cuentas

**Registro**
1. Formulario con nombre, apellido, nick (comprobado en vivo con `nick_available`), correo, celular (selector de país, +57 por defecto, guardado como E.164), contraseña (mínimo 10 caracteres y medidor de fuerza) y la casilla de política de datos.
2. `auth.signUp`. La plantilla de confirmación de Supabase usa `{{ .Token }}`, así que llega un **código de 6 dígitos**. Pantalla de código con `autocomplete="one-time-code"` y "reenviar" (60 s).
3. Verificación del celular: `auth.updateUser({ phone })` envía el SMS y `verifyOtp({ type: 'phone_change' })` lo confirma. Es el único SMS de la vida de la cuenta (salvo que la persona cambie su número).
4. **2FA obligatorio:** `mfa.enroll({ factorType: 'totp' })` → QR + secreto en texto → código de verificación → `generate_recovery_codes()`. Los 8 códigos se muestran una sola vez, con opción de descargarlos o copiarlos y la casilla "los guardé".
5. Se crea el `profile` (trigger desde `auth.users` con los metadatos del signUp).

**Login:** correo + contraseña (AAL1) → código TOTP (AAL2). La app no deja entrar a ninguna ruta de juego sin AAL2, y además las políticas RLS exigen `auth.jwt()->>'aal' = 'aal2'`.

**Recuperación (solo por correo)**
1. "¿Olvidaste tu contraseña?" → correo → respuesta siempre igual ("si existe una cuenta, te enviamos un enlace").
2. El enlace (de un solo uso, que vence en 1 h) abre `/restablecer` con una sesión de recuperación.
3. Pide el código TOTP (o un código de respaldo) **antes** de cambiar la contraseña.
4. `updateUser({ password })` → `signOut({ scope: 'others' })` → aviso de que la contraseña cambió.

**Ajustes de cuenta:** cambiar nombre, nick y avatar; cambiar correo (verifica el nuevo con un código); cambiar celular (SMS); gestionar el 2FA (agregar un segundo autenticador, regenerar los códigos de respaldo); borrar la cuenta (en cascada, con confirmación escribiendo el nick).

**Configuración de Supabase Auth**
- SMTP propio: Resend con dominio, o Gmail con contraseña de aplicación.
- Twilio como proveedor de SMS, con permisos geográficos solo para Colombia (más los países que se pidan).
- Límites: 3 SMS por hora y por número, y 30 por hora en total.
- "Secure password change" activado; enlaces y OTP que vencen en 1 h.
- Lista de URLs de redirección con el dominio de producción y el de staging.

---

## 7. Permisos (RLS)

Regla general: **todas** las tablas tienen RLS activado y niegan por defecto. Todas las políticas exigen `aal2`, con una sola excepción: leer el **propio** `profile` se permite con `aal1`, porque el onboarding lo necesita antes de inscribir el 2FA. Funciones auxiliares (`stable`, `security definer`): `is_member(mesa)`, `is_master(mesa)` y `owns_character(character)`.

| Recurso | Máster de la mesa | Jugador dueño | Otro jugador de la mesa | Fuera de la mesa |
|---|---|---|---|---|
| `mesas`, `mesa_members` | leer y editar | leer | leer | — |
| `invitations` | crear, leer y revocar | (invitado) leer y responder | — | — |
| `skills`, `npcs`, `notes` del máster | CRUD | solo las habilidades que tiene, vía `character_skills` o un ítem equipado | — | — |
| `items` | CRUD | solo los que tiene en `holdings` | — | — |
| `races` | CRUD | leer (para elegir raza) | leer | — |
| `characters` | leer y editar todo | leer; editar los campos del día a día (trigger §5) | vista `party(mesa)`: nombre, título, retrato y nivel | — |
| `holdings` | CRUD (vía RPC) | leer; crear y editar los sueltos; mover vía RPC | — | — |
| `character_skills` | CRUD | leer; `add_twenty` | — | — |
| `secondary_skills`, `weaknesses` | CRUD | editar en `draft` o `changes_requested`; después, leer | — | — |
| `xp_entries` | crear y leer | leer | — | — |
| `missions`, `mission_assignments` | CRUD | leer las suyas | — | — |
| `relationships` (conocidos) | CRUD | CRUD sobre las que salen de su personaje | — | — |
| `notes` de un personaje | CRUD | CRUD | — | — |
| `business_entries` | CRUD | CRUD | — | — |
| `events` | leer los de la mesa | leer los suyos y marcarlos como leídos | — | — |
| `profiles` | — | el propio: todo | nick, nombre y avatar de quienes comparten mesa | — |

**Campos del día a día del jugador:** `resource_spent` (vía RPC), `buffs`, ubicación y ranura de los holdings, `twenties`, notas, conocidos y negocio. **Campos del máster:** XP, ítems, habilidades, misiones, `resource_overrides`, aprobación y `base_stats` después de aprobar.

---

## 8. Configuración de plantilla (`TemplateConfig v1`)

```ts
type StatKey = string            // slug estable, p. ej. "fuerza"
type TemplateConfig = {
  version: 1
  levels: { min: number; max: number }                       // 1..20
  xp: { mode: 'linear'; perLevel: number }
     | { mode: 'incremental'; thresholds: Record<number, number> } // nivel → XP TOTAL acumulada para alcanzarlo (nivel min = 0)
  primaryStats: { key: StatKey; name: string; abbr: string }[]
  pointsTotal: number                                         // suma exacta de las principales
  creationRange: { min: number; max: number }                 // por estadística al crear el personaje
  modifier: { preset: 'dnd' } | { preset: 'custom'; ranges: { from: number; to: number; mod: number }[] }
  proficiency:
    | { mode: 'auto_threshold'; threshold: number; byLevel: { from: number; to: number; bonus: number }[] }
    | { mode: 'by_choice'; byLevel: { from: number; to: number; bonus: number }[] }
  secondaryStats: { enabled: false }
    | { enabled: true; map: Record<StatKey, [{ key: StatKey; name: string }, { key: StatKey; name: string }]> } // 2 por principal; suman 2× la principal
  armorClass: { key: string; name: string; base: number | 'd20'; stats: StatKey[]; addProficiency: boolean }[]
  resources: { key: string; name: string; base: number; spentLabel: string; color: 'vida'|'mana'|'cordura'|'otro' }[]
  tiers: { key: string; name: string; color: string }[]       // de mayor a menor
  equipmentSlots: { key: string; name: string; icon: string; allowsModifiers: boolean }[]
  secondarySkills: { mode: 'free' } | { mode: 'predefined'; list: { key: string; name: string; stat: StatKey }[] }
  modules: {
    chest: boolean; missions: boolean; weaknesses: boolean
    business: { enabled: false } | { enabled: true; feePercent: number; feeName: string }
    skillImprovement: { enabled: false } | { enabled: true; twentiesNeeded: number }
  }
  weightUnit: 'kg' | 'lb'
}
```

### 8.1 Preset Reminiscencia (extraído del Excel)
- **Niveles:** 1–20. **XP incremental acumulada:** 2: 900 · 3: 2.700 · 4: 6.500 · 5: 14.000 · 6: 23.000 · 7: 34.000 · 8: 48.000 · 9: 64.000 · 10: 85.000 · 11: 101.000 · 12: 122.000 · 13: 137.000 · 14: 157.000 · 15: 177.000 · 16: 202.000 · 17: 232.000 · 18: 262.000 · 19: 302.000 · 20: 342.000.
- **Principales:** Fuerza (FUE), Destreza (DES), Constitución (CON), Inteligencia (INT), Sabiduría (SAB), Apariencia (APA). Total **72**. Rango al crear: 1–30.
- **Bonificador:** preset D&D, `clamp(floor((p − 10) / 2), −5, +10)`, idéntico a la columna H del Excel.
- **Competencia** `auto_threshold`: si la base es ≥ 14 → niveles 1–4: +2 · 5–8: +4 · 9–12: +6 · 13–16: +8 · 17–20: +10 (columnas I y U9 del Excel).
- **Secundarias** (2 por principal, que suman 2× la principal; 144 en total con todas en 12):
  - Fuerza → Estamina, Musculatura
  - Destreza → Balance, Puntería
  - Constitución → Resistencia, Salud
  - Inteligencia → Conocimiento, Lógica
  - Sabiduría → Fuerza de voluntad, Intuición
  - Apariencia → Carisma, Verborrea
- **Armor class:** Bloqueo = 10 + CON · Esquivar = 10 + DES · Ataque = d20 + FUE + DES. Ninguno suma competencia aparte; la "suma al dado" de la estadística ya la incluye.
- **Recursos:** Vida 20 ("Daño sufrido") · Maná 20 ("Usado") · Cordura 20 ("Perdida").
- **Tiers:** SS (oro), S (carmesí), A (violeta), B (azul), C (verde), D (bronce), E (gris).
- **Ranuras (15)**, en la disposición del Excel:
  - Hombrera izquierda · Casco · Hombrera derecha
  - Mano izquierda · Pechera · Mano derecha
  - Anillo izquierdo · Grebas · Anillo derecho
  - Arma principal · Botas · Arma secundaria
  - Amuleto izquierdo · Mochila (`allowsModifiers: false`) · Amuleto derecho
- **Habilidades secundarias:** lista libre, cada una con su "suma al dado".
- **Módulos:** baúl, misiones y debilidades activos; negocio activo (30 %, "Susurradores"); mejora de habilidad con 10 veintes.
- **Peso:** kg.

### 8.2 Preset DnD clásico (5e, contenido del SRD 5.1, CC-BY-4.0, con atribución en la página de créditos)
- **Niveles:** 1–20. **XP acumulada:** 2: 300 · 3: 900 · 4: 2.700 · 5: 6.500 · 6: 14.000 · 7: 23.000 · 8: 34.000 · 9: 48.000 · 10: 64.000 · 11: 85.000 · 12: 100.000 · 13: 120.000 · 14: 140.000 · 15: 165.000 · 16: 195.000 · 17: 225.000 · 18: 265.000 · 19: 305.000 · 20: 355.000.
- **Principales:** Fuerza (FUE), Destreza (DES), Constitución (CON), Inteligencia (INT), Sabiduría (SAB), Carisma (CAR). Total **72** (igual al array estándar 15/14/13/12/10/8). Rango al crear: 8–15.
- **Bonificador:** preset D&D. **Competencia** `by_choice`: 1–4: +2 · 5–8: +3 · 9–12: +4 · 13–16: +5 · 17–20: +6.
- **Secundarias:** desactivadas.
- **Habilidades secundarias predefinidas:**
  - Acrobacias (DES), Arcanos (INT), Atletismo (FUE), Engaño (CAR), Historia (INT), Interpretación (CAR)
  - Intimidación (CAR), Investigación (INT), Juego de manos (DES), Medicina (SAB), Naturaleza (INT), Percepción (SAB)
  - Perspicacia (SAB), Persuasión (CAR), Religión (INT), Sigilo (DES), Supervivencia (SAB), Trato con animales (SAB)
  - Salvaciones de FUE, DES, CON, INT, SAB y CAR
- **Armor class:** Clase de armadura = 10 + DES · Ataque cuerpo a cuerpo = d20 + FUE + competencia · Ataque a distancia = d20 + DES + competencia.
- **Recursos:** Vida 10 (el máster ajusta el máximo de cada personaje).
- **Tiers:** Artefacto, Legendario, Muy raro, Raro, Poco común, Común.
- **Ranuras:** Cabeza, Cuello, Capa, Armadura, Manos, Anillo 1, Anillo 2, Cinturón, Pies, Mano principal, Mano secundaria.
- **Módulos:** baúl, misiones y debilidades activos; negocio y mejora por veintes desactivados.
- **Peso:** kg.

### 8.3 Objetivos de los modificadores de ítems y buffs
`target` es uno de estos: `stat:<statKey>` (principal o secundaria), `ac:<key>`, `resource:<key>` (sube el máximo) o `skill2:<key>` (una habilidad secundaria predefinida).

---

## 9. Motor de reglas (`src/domain/rules`)

Son funciones puras y deterministas. Reciben `config` y el estado del personaje (base, XP, holdings equipados con los modificadores de sus ítems, buffs, gastos y overrides) y devuelven una `HojaCalculada` inmutable.

### 9.1 Fórmulas
- `nivel(xp)`:
  - incremental: el mayor `L` en `[min, max]` con `umbral(L) ≤ xp`, siendo `umbral(min) = 0`.
  - lineal: `min(max, min + floor(xp / perLevel))`.
- `bonificador(p)`: preset D&D `clamp(floor((p − 10)/2), −5, 10)`, o la tabla de rangos personalizada.
- `competencia(nivel)`: el bono del tramo que contiene al nivel.
- `aplicaCompetencia(stat)`: en `auto_threshold`, si `base[stat] ≥ threshold`; en `by_choice`, nunca para estadísticas.
- `bonoEquipo(target)`: Σ `value` de los modificadores con ese `target` en los holdings con `location = 'equipado'` (y en ranuras con `allowsModifiers`).
- `sumaAlDado(stat) = bonificador(base) + (aplicaCompetencia ? competencia(nivel) : 0) + bonoEquipo('stat:'+stat) + buff('stat:'+stat)`
- `ac(e) = (e.base numérico ? e.base : 0) + Σ sumaAlDado(s ∈ e.stats) + (e.addProficiency ? competencia(nivel) : 0) + bonoEquipo('ac:'+e.key) + buff('ac:'+e.key)`. Si la base es `'d20'`, se muestra "d20 + X".
- `recursoMax(r) = (override ?? r.base) + bonoEquipo('resource:'+r.key)`; `recursoActual = recursoMax − gastado`.
- `habilidadSecundaria(h) = (h.stat ? sumaAlDado(h.stat) : 0) + (h.proficient ? competencia(nivel) : 0) + h.extra_bonus + bonoEquipo('skill2:'+h.key)`.
- `peso(location) = Σ cantidad × (item.weight ?? custom_weight)`.
- `negocio(monto) = { comision: floor(monto × pct/100), ganancia: monto − comision }`.
- `habilidadesOtorgadas`: las de `item_skills` de los ítems equipados, que se muestran marcadas "por equipo".

### 9.2 Caso de prueba de referencia (Excel)
Con el preset Reminiscencia, las 18 estadísticas en 12, XP = 17.750 y nada equipado:
- nivel **5**; competencia **+4**; cada bonificador **+1**; ninguna aplica competencia (12 < 14); suma al dado **1** en todas.
- Bloqueo **11**, Esquivar **11**, Ataque **d20 + 2**.
- Vida 20, Maná 20, Cordura 20.
- Principales **72 → válido**; secundarias **144 → válido**, y cada par = 24 = 2 × 12.

Casos extra:
- DES 14 en nivel 5 → +2 + 4 = **6**.
- Un ítem equipado `{stat:fuerza, +2}` → FUE 3 y Ataque d20 + 4.
- La mochila con modificadores no suma.
- Los niveles límite 1 y 20, y XP justo en un umbral.
- Bonificadores con 1 → −5, 30 → +10 y 31 → +10.
- 5e: FUE 15 en nivel 1 con Atletismo competente → +2 + 2 = 4.

### 9.3 Validación de puntos (`validarPuntos`)
Devuelve una lista de `{ campo, mensaje }`:
- **Principales:** suma ≠ `pointsTotal` → "Te faltan N puntos" o "Te pasaste por N puntos". Cada una dentro de `creationRange` → "Fuerza debe estar entre 1 y 30".
- **Secundarias activas:** para cada principal `P`, `a + b = 2 × base[P]` → "Estamina y Musculatura deben sumar 30 (llevan 28)"; cada secundaria ≥ 1.
- **Raza:** los valores de la raza solo precargan; no alteran la validación.

La misma validación existe en SQL dentro de `submit_character` (suma y pares), para que no se pueda saltar desde el cliente.

---

## 10. Flujos de pantalla

**Rutas**
- `/entrar`, `/registro`, `/verificar-correo`, `/verificar-celular`, `/2fa/configurar`, `/2fa`, `/recuperar`, `/restablecer`
- `/` (tus mesas e invitaciones), `/ajustes`
- `/mesa/:id` con estas vistas:
  - **Máster:** `/configurar` (asistente), `/panel`, `/glosario/{habilidades|razas|items|npcs|notas}`, `/aprobaciones`, `/miembros`, `/misiones`
  - **Jugador:** `/crear-personaje`, `/hoja/{general|habilidades|equipo|inventario|misiones|informacion|conocidos|secundarias|negocio}`
- `/creditos`, `/privacidad`

**Asistente de configuración** (máster, al abrir la mesa sin `setup_completed_at`):
1. Base (DnD clásico · Reminiscencia · mis plantillas); "usar tal cual" salta al paso 10.
2. Niveles y XP (lineal o incremental; la tabla de umbrales muestra la diferencia con el nivel anterior).
3. Principales (nombres, abreviaturas, total, rango) y tabla de bonificador.
4. Competencia.
5. Secundarias (activar y nombrar 2 por principal).
6. Armor class (lista editable de entradas).
7. Recursos.
8. Tiers (ordenables arrastrando o con botones subir/bajar; accesible con teclado).
9. Ranuras y módulos.
10. Resumen con la **hoja de ejemplo calculada en vivo** + "Guardar también como plantilla" → `complete_setup`.

El borrador se guarda en localStorage (envuelto en try/catch) y en el estado del asistente.

**Creación de personaje** (jugador, al entrar a una mesa configurada y sin personaje):
- Identidad → reparto (contador fijo de "te quedan X", +/− y entrada numérica; con secundarias, cada par muestra "repartir 2× FUE = 30") → habilidades secundarias (5e: casillas de competencia; Reminiscencia: lista libre) y debilidades → revisión con la hoja calculada → **enviar**.
- Estados visibles: borrador, en revisión (solo lectura, con "retirar envío"), cambios pedidos (banner con el comentario) y aprobado.

**Panel del máster**
- Tarjetas del grupo con barras de recursos en vivo; aprobaciones pendientes; habilidades listas para mejorar; registro de eventos.
- Acciones rápidas: **Entregar**, **Dar XP**, **Nueva misión**.

**Entregar:** destinatarios (varios jugadores y/o NPC) → ítems con cantidad y/o habilidades (con búsqueda y filtro por tier) → resumen → confirmar.

**Hoja del jugador:** las pestañas listadas arriba en las rutas (`/hoja/...`); Negocio solo aparece si el módulo está activo. Equipo como silueta (tablet y escritorio) o grilla de ranuras (celular); tocar una ranura abre una hoja inferior con los ítems compatibles del inventario.

---

## 11. UI/UX

### 11.1 Tema "Forja" (tokens)
Referencia visual: `docs/design/forja.dc.html` (artboard 9 del lienzo de diseño). Es un tema **oscuro**; un modo claro queda fuera de v1 (se puede derivar después de los mismos tokens).

**Base**
| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#151315` | fondo de la página |
| `--surface-sidebar` | `#121012` | navegación lateral |
| `--surface-1` | `#1d1a1d` | tarjetas y paneles |
| `--surface-2` | `#241f24` | elemento activo de la navegación, hover |
| `--border` | `#2f2a2f` | bordes de tarjetas |
| `--track` | `#2a252a` | fondo de barras de progreso |
| `--text` | `#f0ebe6` | texto principal |
| `--text-soft` | `#c4bcb5` | texto secundario sobre tintes de color |
| `--text-muted` | `#b3aaa3` | etiquetas y datos de apoyo |
| `--brand` | `#f08a5d` | marca y retrato |

**Colores de estadística** (se asignan por orden a las principales de la plantilla; si hay más de 6, la serie sigue con lima `#a8cf5a` / `#c3e08a` y cian `#62c6dc` / `#86d6e4`). Cada tarjeta usa el tono al 7 % como fondo, al 32 % como borde y la "tinta" para la abreviatura y el número; sus secundarias heredan el color.
| Posición | Tono | Tinta (texto) | Reminiscencia | 5e |
|---|---|---|---|---|
| 1 | `#f08a5d` brasa | `#f6a983` | Fuerza | Fuerza |
| 2 | `#5cc9a7` jade | `#86dcc0` | Destreza | Destreza |
| 3 | `#e6b450` ámbar | `#f0cb7e` | Constitución | Constitución |
| 4 | `#6fb3f2` cielo | `#98c9f6` | Inteligencia | Inteligencia |
| 5 | `#b394f0` violeta | `#c9b2f5` | Sabiduría | Sabiduría |
| 6 | `#f07fa8` rosa | `#f5a3c1` | Apariencia | Carisma |

**Recursos:** vida `#ef6f6a` (etiqueta `#f49a96`) · maná `#5fa8f0` (`#92c3f5`) · cordura `#c08cf0` (`#d3b3f5`) · otros recursos toman la serie de estadísticas · XP `#e6b450`.

**Secciones** (ícono, título y acción principal de cada sección usan su color; el botón principal es ese color con texto `#151315`):
| Sección | Color |
|---|---|
| Hoja | brasa `#f6a983` |
| Habilidades | cian `#86d6e4` (relleno `#62c6dc`) |
| Equipo | bronce `#e2b98c` |
| Inventario y baúl | ámbar `#f0cb7e` |
| Misiones | cielo `#98c9f6` |
| Información | jade `#86dcc0` |
| Conocidos | violeta `#c9b2f5` |
| Debilidades | rosa `#f5a3c1` |
| Armor class | acero `#b6c8da` |
| Panel del máster y glosarios | los mismos colores según el tipo (ítems bronce, habilidades cian, NPC violeta, razas jade, notas cielo) |

**Estado:** éxito `#86dcc0`, aviso `#f0cb7e`, peligro `#f49a96`; el foco es un anillo de 2 px `#f0ebe6` con 2 px de separación.

**Contraste medido** (WCAG): texto principal 13,7–15,6:1; todas las tintas y etiquetas de color ≥ 7,1:1 sobre cualquier superficie, incluidos los tintes de las tarjetas; barras ≥ 5,1:1 sobre su fondo; texto oscuro sobre botones de color ≥ 11:1. Un script en CI vuelve a medir todos los pares (≥ 4,5:1 texto, ≥ 3:1 componentes). Los colores de los tiers vienen de la configuración, y el componente elige texto claro u oscuro según la luminancia y muestra siempre la letra o el nombre.

### 11.2 Tipografía y detalles
- **Literata** (variable, 500/600/700, con eje óptico) para títulos, nombres, números grandes y "suma al dado"; cursiva para el título del personaje.
- **Nunito** (400/600/700) para el cuerpo y la interfaz; 15 px de base en escritorio y 16 px en el celular; `font-variant-numeric: tabular-nums` en todas las cifras.
- Escala fluida con `clamp()`; las etiquetas nunca bajan de 13 px.
- Superficies planas, sin degradados ni texturas; radio de 14 px en tarjetas y 10 px en controles.
- Medallón circular con la abreviatura de cada estadística, en su color; retrato en marco hexagonal con borde brasa.
- **Íconos de línea propios** (trazo 1,6, coloreados según la sección) para la navegación, las secciones, las 15 ranuras y los recursos; Lucide solo para íconos genéricos de interfaz (cerrar, buscar, menú).

### 11.3 Layouts
- **< 640 px:** una columna; barra inferior con 5 pestañas + "más"; cabecera fija con nombre, vida y maná; hojas inferiores (Radix Dialog) para detalles y acciones; zonas táctiles ≥ 44 px.
- **640–1024 px:** riel lateral, contenido en 2 columnas, silueta de equipo.
- **≥ 1024 px:** navegación + contenido + panel de contexto (grupo y eventos para el máster; resumen para el jugador).
- Container queries en las grillas de estadísticas, tarjetas y glosarios.
- Manifest de PWA para instalarla; sin service worker de offline.

### 11.4 Accesibilidad (WCAG 2.2 AA)
- `lang="es"`, landmarks y orden de encabezados; enlace "saltar al contenido".
- Foco visible de 2 px (`#f0ebe6`) con separación; todo operable con teclado; sin trampas de foco (Radix).
- Formularios: `<label>` en cada campo, errores con `aria-describedby` y `aria-invalid`, y resumen de errores enfocable al enviar.
- OTP en un solo `<input inputmode="numeric" autocomplete="one-time-code">` presentado con segmentos visuales.
- Steppers con `aria-label` ("Fuerza, 12. Aumentar") y valor anunciado con `aria-live="polite"`.
- Región `aria-live` global para los eventos de Realtime.
- Nada se comunica solo con color; funciona al 200 % de zoom y en 320 px de ancho sin scroll horizontal.
- `prefers-reduced-motion` respetado (el tema es oscuro siempre en v1).
- axe-core en Playwright (0 violaciones serias o críticas) en las 3 vistas.

### 11.5 Animación (GSAP)
- Solo `transform` y `opacity`; duraciones de 150–350 ms; curvas `power2.out` y `power3.out`.
- **Animaciones:**
  - fundido + y:8 px entre pestañas y rutas;
  - conteo y destello cuando cambian las cifras;
  - lista escalonada al entrar (stagger 0,03 s, máx. 12 elementos);
  - ítem entregado con Flip hacia el inventario;
  - subida de nivel con un sigilo dibujado con DrawSVG (1,2 s, que se puede saltar);
  - toasts deslizantes.
- `gsap.matchMedia()` con `(prefers-reduced-motion: reduce)` → `duration: 0`.
- `useGSAP` con scope para limpiar al desmontar. Sin animaciones en el primer render de listas largas.

### 11.6 Textos
Español con tuteo, frases cortas y verbos al inicio en los botones ("Crear mesa", "Enviar a aprobación"). Los errores dicen qué pasó y qué hacer. Los estados vacíos invitan a la acción.

---

## 12. Manejo de errores

- `src/lib/errors.ts` convierte en un mensaje en español los errores de Auth (credenciales, OTP vencido o inválido, límite de frecuencia), las claves `P0001` de las RPC (`CODE_NOT_FOUND`, `ALREADY_MEMBER`, `USER_NOT_FOUND`, `NOT_MASTER`, `CONFIG_LOCKED`, `POINTS_INVALID`, `SLOT_MISMATCH`, `RATE_LIMITED`…), las violaciones de RLS (`42501` → "No tienes permiso para esto") y los fallos de red. Nunca muestra el mensaje crudo.
- **Mutaciones optimistas** en recursos, buffs, veintes y movimiento de holdings, con rollback y toast si fallan.
- **Concurrencia:** los contadores se cambian solo con RPC atómicas; el resto de los campos, último en escribir gana; Realtime refresca.
- **Error boundary** por ruta con "Reintentar"; banner "Sin conexión" (`navigator.onLine` + fallos de fetch); las mutaciones se deshabilitan mientras no haya conexión.
- **Subidas:** validación de tipo y tamaño antes de comprimir; error claro si se pasa del límite.

---

## 13. Seguridad y privacidad

- RLS en todo, `aal2` en todas las políticas y `security definer` con `search_path = ''`.
- Claves: la `anon` es pública; la `service_role` solo vive en la Edge Function y en los secretos de GitHub. Variables en `.env.local`, fuera de git.
- Cabeceras en Cloudflare (`public/_headers`): CSP estricta (self, `*.supabase.co` y `wss://*.supabase.co`), HSTS, `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`. `frame-ancestors 'none'`.
- Anti-fraude de SMS: permisos geográficos de Twilio y límites de §6.
- Anti-enumeración: misma respuesta en la recuperación; las invitaciones por correo tienen límite de frecuencia (sí revelan si un correo existe, riesgo aceptado para un grupo pequeño).
- **Privacidad:** se recogen solo los datos que piden los requerimientos; el celular solo lo ve su dueño; la página `/privacidad` y el consentimiento siguen la idea de la ley colombiana de habeas data (Ley 1581 de 2012). **Debe revisarla una persona con criterio legal antes de abrir la plataforma al público**; borrar la cuenta elimina los datos personales.

---

## 14. Pruebas

| Nivel | Herramienta | Cobertura |
|---|---|---|
| Motor de reglas | Vitest | §9.2 completo, validaciones, presets; ≥ 95 % de líneas en `src/domain` |
| SQL / RLS / RPC | Vitest + PGlite (modo local) y pgTAP en CI | matriz de §7 (máster, dueño, otro jugador, extraño × tabla × operación), cada RPC con sus errores, trigger `characters_guard` |
| Componentes | Vitest + Testing Library | reparto de puntos, asistente, campo OTP, silueta de equipo, steppers |
| E2E | Playwright (390×844, 820×1180, 1440×900) + axe | recorrido completo (abajo) en modo local; en CI, también contra Supabase local (`supabase start`) |
| Visual | capturas de Playwright | se revisan en cada fase y se comparten con el usuario |

**Recorrido E2E principal:**
1. Registro de máster y jugador (con códigos del buzón de desarrollo).
2. 2FA de los dos.
3. El máster crea la mesa y elige Reminiscencia "tal cual".
4. El jugador se une con el código, crea un personaje con todo en 12 y lo envía.
5. El máster pide cambios; el jugador corrige y reenvía; el máster aprueba.
6. El máster crea "Espada de hueso" (arma principal, +2 FUE) y la entrega.
7. El jugador la equipa → FUE 3 y Ataque d20 + 4.
8. El máster da 17.750 de XP → nivel 5 con animación.
9. El jugador recibe 5 de daño y queda en Vida 15/20.

---

## 15. Despliegue y entornos

| Entorno | Backend | Frontend | Uso |
|---|---|---|---|
| Local | adaptador `local` (PGlite) | `pnpm dev` | desarrollo en cualquier máquina, sin cuentas |
| CI | Supabase CLI (`supabase start`, Docker del runner) | build | pgTAP + E2E contra el backend real |
| Staging | Supabase Free (proyecto 1) | Cloudflare Pages (previews) | pruebas con datos falsos |
| Producción | Supabase Free (proyecto 2) | Cloudflare Pages (`main`) | uso real |

**GitHub Actions**
- `ci.yml` (en cada PR): lint, typecheck, Vitest, pgTAP, Playwright y build.
- `deploy.yml` (en `main`): `supabase db push` a producción y deploy a Cloudflare Pages.
- `keepalive.yml` (diario): una consulta liviana a staging y producción para evitar la pausa por inactividad.
- `backup.yml` (semanal): `pg_dump` cifrado como artefacto (retención de 90 días).

**Lo que debe crear el usuario (fase 5, guiado):** cuentas de GitHub, Supabase (2 proyectos), Cloudflare, Twilio (con saldo; en modo prueba solo envía a números verificados) y SMTP (Resend con dominio propio de unos USD 10 al año, o Gmail con contraseña de aplicación).

---

## 16. Fases de implementación

| Fase | Entrega | Hecho cuando… |
|---|---|---|
| **0 · Cimientos** | proyecto Vite + TS + pnpm, Tailwind con tokens, componentes UI base, capa `Db` con adaptador local (PGlite + stub de auth), migración base, CI, motor de reglas y presets | §9.2 pasa; la app arranca en modo local; CI en verde |
| **1 · Cuentas** | registro, verificación de correo y celular, 2FA obligatorio + códigos de respaldo, login, recuperación, ajustes, perfiles y avatar | E2E de cuentas en 3 vistas; pruebas de RLS de perfiles |
| **2 · Mesas y plantillas** | crear, unirse, invitar y bandeja; miembros; asistente completo con 3 presets; plantillas guardadas | un máster configura una mesa con cada preset y un jugador se une |
| **3 · Glosarios del máster** | habilidades, razas, ítems (con modificadores e imagen), NPC, relaciones, notas, entregar, dar XP, misiones, panel y eventos | matriz de RLS de glosarios en verde; entrega atómica probada |
| **4 · Personaje** | creación + aprobación, la hoja con todas las pestañas, equipo, inventario y baúl, veintes, negocio, Realtime | recorrido E2E completo (§14) en verde en 3 vistas |
| **5 · Pulido y producción** | animaciones GSAP, auditoría de accesibilidad y rendimiento (Lighthouse ≥ 90 en celular), adaptador Supabase verificado en staging, deploy a producción | URL pública funcionando con las cuentas del usuario |

---

## 17. Riesgos y verificaciones pendientes

1. **Verificar el celular de una cuenta creada con correo** (`updateUser({phone})` + `phone_change`) en Supabase Free con Twilio: se confirma en staging en la fase 5 (en local está simulado).
2. **Twilio en modo prueba** solo envía a números verificados; hay que cargar saldo para producción (monto mínimo por confirmar al crear la cuenta).
3. **Pausa de Supabase Free** por inactividad: la mitiga `keepalive.yml`; si falla, el máster ve "Despertando servidor…" y Supabase se reactiva desde el panel.
4. **Fidelidad del adaptador local:** el stub de `auth` no reproduce todo Supabase Auth; por eso CI también prueba contra la pila real y la fase 5 valida en staging.
5. **Contenido de 5e:** solo el SRD 5.1 (CC-BY-4.0), con atribución en `/creditos`; nada de contenido no-SRD.
6. **Íconos del Excel:** no se reutilizan (posible licencia de terceros); se dibujan íconos originales.

---

## 18. Glosario

- **Mesa:** partida o campaña. **Máster:** quien la crea y la dirige. **Jugador:** quien entra con código o invitación.
- **Plantilla:** el conjunto de reglas (§8); la mesa guarda una copia congelada.
- **Suma al dado:** el total que se suma a una tirada para una estadística (bonificador + competencia + equipo + buff).
- **Holding:** un ítem (o un objeto suelto) que tiene un personaje o un NPC, con su cantidad y ubicación.
- **AAL2:** sesión autenticada con el segundo factor.
