# Grimorio: qué hace cada fase y cómo verificarla

Versión final con las fases 0 a 5 integradas, la infraestructura migrada a **Cloudflare Pages + Railway + Postgres** (10 de diciembre de 2026) y las **modificaciones** del documento `Modificaciones.docx` (31 objetivos en 8 fases, 12 de diciembre de 2026). Las fases están en la rama `fase-0-cimientos`, la migración en `migracion-railway` y las modificaciones en `modificaciones`. Las modificaciones se explican en la [sección final](#modificaciones-12-de-diciembre-de-2026).

| Fase | Commit | Entrega |
| --- | --- | --- |
| 0 · Cimientos | `9d39281` (+ `94561c2`, versiones) | Proyecto, tema Forja, motor de reglas, presets, capa de datos |
| 1 · Cuentas | `d52f679` | Registro, verificación, 2FA, recuperación, ajustes |
| 2 · Mesas y plantillas | `72f6b8c` | Mesas, invitaciones, miembros, asistente de reglas |
| 3 · Glosarios del máster | `46a8a0d` | Habilidades, razas, ítems, NPC, notas, entregar, XP, misiones, panel |
| 4 · Personaje | `4b945b2` | Creación, aprobación, hoja con 9 pestañas, equipo, inventario |
| 5 · Pulido y producción | `4088f27` | Animaciones, accesibilidad, rendimiento, despliegue |
| Migración · Pages + Railway | `b982749`, `dc5eddc`, `2f6c35a` (+ documentación) | API propia en Node con Postgres; sin Supabase ni Docker; sin celular; 2FA opcional |
| Modificaciones · 8 fases | `e6eb9e7` … `01a3fdd` | Ver la tabla de la sección «Modificaciones» |

**Estado de las pruebas en la versión final**

- 274 pruebas unitarias, de la API y de la base: `pnpm test`. Las 84 de la API también pasan sobre PostgreSQL 18 real (`TEST_DATABASE_URL`).
- Las migraciones nuevas (0007–0012) se probaron también sobre una base PostgreSQL 18 **con datos de antes**: la configuración pasa sola a la versión 2, los buffos a efectos, el texto de «Efectos» de los ítems a la descripción y las ventas del negocio viejo a un negocio por personaje.
- Con PostgreSQL 18 instalado (como en un PC con Windows): las e2e, máster y jugador en dos navegadores a la vez, imágenes, código de respaldo, cambio de correo, borrar cuenta y datos que siguen al reiniciar.
- 14 pruebas de punta a punta en celular (390 px), tablet (820 px) y escritorio (1440 px): `pnpm e2e`. Una de ellas, `e2e/modificaciones.spec.ts`, recorre las modificaciones.
- Lint y typecheck limpios.
- Las e2e incluyen el recorrido completo de la spec §14 y revisión de accesibilidad con axe en todas las pantallas.

---

## Antes de verificar

```bash
pnpm install
pnpm dev            # front en http://localhost:5173 y API en http://localhost:8787
```

Todo se puede probar en tu computador sin crear cuentas en ningún servicio, y sin Docker:

- La API corre con un Postgres embebido (PGlite) guardado en la carpeta `.data/`.
- Los correos no se envían: el código o el enlace aparecen en el **Buzón dev**, el botón de la cabecera o del pie de página.
- El 2FA es opcional: actívalo en Ajustes. El código TOTP lo das con tu app autenticadora (escanea el QR) o lo copias del Buzón dev, que muestra el código vigente de cada cuenta.
- Para hacer de máster y de jugador a la vez, usa dos navegadores, o una ventana normal y otra de incógnito.
- Para empezar de cero: Buzón dev → **Borrar datos locales** (o borra la carpeta `.data/`).

Sugerencia: crea dos cuentas al empezar, `Master1` y `Jugador1`, y úsalas en todas las fases.

---

## Fase 0 · Cimientos

**Qué hace**
- Arma el proyecto con React 19 + Vite 8 + TypeScript 7 estricto + pnpm, Tailwind 4 con los tokens del tema **Forja** y fuentes Literata y Nunito.
- Incluye el **motor de reglas** puro: bonificador, competencia, nivel por XP, hoja calculada, armor class, recursos, peso, negocio y validación del reparto.
- Trae los presets **Reminiscencia** (sacado del Excel) y **DnD clásico** (5e, SRD 5.1).
- Crea la capa de datos `Db`: el front pide los datos a la API, que los consulta en Postgres con RLS real.

**Dónde está:** `src/domain`, `src/data`, `src/ui`, `db/migrations/0000_plataforma.sql` y `0001_base.sql`.

**Cómo verificarlo**
1. Abre `http://localhost:5173/demo/hoja`. Es la hoja de ejemplo de Sebastián, calculada por el motor:
   - todo en 12 y 17.750 de XP dan **nivel 5**;
   - Bloqueo 11, Esquivar 11 y **Ataque d20 + 2**.
2. Cambia el tamaño de la ventana: el diseño se adapta sin scroll horizontal.

**Pruebas:** `modifiers`, `levels`, `sheet` (caso del Excel, spec §9.2), `config`, `presets`, `validation`, `tokens` (contraste WCAG de todos los colores) y `server/test/base.test.ts`; e2e `demo.spec.ts` en 3 vistas.

---

## Fase 1 · Cuentas

**Qué hace**
- **Registro**:
  - nombre, apellido, nick (comprueba en vivo si está libre), correo y contraseña con medidor de fuerza (mínimo 10);
  - casilla de política de datos.
  - Sin celular.
- **Verificación**: código de 6 dígitos por correo; al verificarlo, entras directo a «Tus mesas».
- **2FA opcional, desde Ajustes**:
  - QR y clave para la app autenticadora (TOTP);
  - luego **8 códigos de respaldo** que se muestran una sola vez, con copiar, descargar y la casilla «los guardé»;
  - se puede agregar otro autenticador, regenerar los códigos o desactivarlo con un código vigente.
- **Login**:
  - correo y contraseña;
  - si la cuenta tiene 2FA, el código TOTP. Hasta escribirlo no se entra a ninguna pantalla de juego, y la API no entrega datos.
  - El mismo código de 30 s no sirve dos veces.
- **Recuperación solo por correo y solo para la propia cuenta**:
  - la respuesta es siempre la misma, exista o no la cuenta;
  - el enlace vence en 1 hora y sirve una vez;
  - **si la cuenta tiene 2FA, pide el TOTP (o un código de respaldo) antes de cambiar la contraseña**.
- **Código de respaldo**: entra y desactiva el 2FA, que se puede activar de nuevo en Ajustes.
- **Ajustes**:
  - perfil y avatar (se convierte a WebP en el navegador);
  - cambiar correo (con código), pidiendo la contraseña actual;
  - 2FA;
  - cambiar contraseña, pidiendo la actual; cierra las demás sesiones;
  - borrar la cuenta, escribiendo tu nick y tu contraseña.
- **Protecciones de la API**:
  - contraseñas con scrypt;
  - sesión en cookie `httpOnly`;
  - límite de intentos;
  - los códigos se guardan cifrados con hash y valen 5 intentos.

**Dónde está:**
- `src/features/auth`;
- `server/src/auth` (registro, sesiones, códigos, TOTP, límites);
- `server/src/correo` (Resend y Buzón dev);
- `db/migrations/0000_plataforma.sql` y `0002_cuentas.sql`.

**Cómo verificarlo**
1. Ve a **Crear cuenta**, llena el formulario y envíalo.
2. Abre el **Buzón dev**, copia el código del correo y verifícalo: entras a «Tus mesas».
3. **Salir** → **Entrar**: solo pide correo y contraseña.
4. **Ajustes → Activar 2FA**: escanea el QR con tu app (o usa el código del Buzón dev), guarda los 8 códigos y marca «Los guardé».
5. **Salir** → **Entrar**: ahora pide el código del autenticador.
6. En la pantalla del código, toca **Usar un código de respaldo**: entras y el 2FA queda desactivado. Actívalo otra vez en Ajustes.
7. **Salir** → **¿Olvidaste tu contraseña?** → abre el enlace del Buzón dev. Te pide el TOTP antes de dejarte poner la contraseña nueva.
8. En **Ajustes**:
   - sube un avatar y cambia tu nombre;
   - cambia la contraseña con una actual equivocada (falla) y luego con la correcta;
   - desactiva el 2FA con un código vigente.

**Pruebas:**
- `server/test/cuentas.test.ts`, con la API completa:
  - registro sin celular y entrada directa;
  - correo y nick únicos, contraseña corta, datos raros;
  - 5 intentos por código;
  - 2FA opcional, código repetido rechazado;
  - códigos de respaldo de un solo uso;
  - recuperación con TOTP que cierra las demás sesiones;
  - contraseña actual para correo, contraseña y borrado;
  - avatar solo en la carpeta propia y validado por su contenido;
  - CSRF, inyección de SQL, límite de intentos y secreto del proxy.
- `errors.test.ts` (mensajes en español).
- e2e `cuentas.spec.ts` en 3 vistas y `estrecho.spec.ts` a 320 px.

---

## Fase 2 · Mesas y plantillas

**Qué hace**
- **Tus mesas**:
  - crear una mesa (quedas como máster) y unirse con el código (formato `K7Q-XM2`);
  - **bandeja de invitaciones** para aceptar o rechazar.
- **Miembros**:
  - ver el código, copiarlo o generar otro;
  - **invitar por nick o correo** (máximo 20 por hora) y revocar invitaciones;
  - expulsar jugadores (su personaje se archiva).
- **Asistente de reglas de 10 pasos**:
  1. Base: DnD clásico, Reminiscencia, Personalizada o tus plantillas guardadas. «Usar tal cual» salta al resumen.
  2. Niveles y XP: lineal o incremental, con la diferencia con el nivel anterior.
  3. Principales: nombre, abreviatura, total de puntos, rango y tabla de bonificador D&D o personalizada.
  4. Competencia: automática por umbral o por elección, con tramos por nivel.
  5. Secundarias: 2 por principal.
  6. Armor class: base numérica o d20, qué estadísticas suma y si suma competencia.
  7. Recursos.
  8. Tiers, ordenables con botones subir y bajar.
  9. Ranuras y módulos: baúl, misiones, debilidades, negocio con comisión, mejora por veintes y habilidades secundarias libres o predefinidas.
  10. **Resumen con la hoja de ejemplo calculada en vivo** y «Guardar también como plantilla».
- El borrador del asistente se guarda en el navegador.
- Las reglas se pueden editar hasta que se aprueba el primer personaje; desde ahí quedan fijas.
- Panel de **Avisos** de la mesa: quién entró, invitaciones y entregas.

**Dónde está:** `src/features/mesas`, `src/features/mesa`, `src/features/plantillas`, `db/migrations/0003_mesas.sql`.

**Cómo verificarlo**
1. Con `Master1`: **Crear mesa** → elige **Reminiscencia** → **Usar tal cual** → mira la hoja de ejemplo → **Guardar reglas**.
2. Crea otra mesa con **Personalizar**:
   - agrega una estadística en el paso 3;
   - reordena tiers en el paso 8;
   - en el resumen, marca «Guardar también como plantilla».

   En una tercera mesa la plantilla aparece en el paso 1.
3. En **Miembros**, invita a `Jugador1` por su nick y anota el código de otra mesa.
4. **Salir** → entra con `Jugador1`. La invitación aparece en **Tus mesas**: acéptala. Luego únete a la otra mesa con el código.
5. Vuelve como `Master1`: en **Avisos** aparece que el jugador entró.

**Pruebas:**
- `mesas.test.ts`:
  - código, unirse, ver la mesa solo si eres miembro;
  - invitaciones, bandeja, revocar y expulsar;
  - guardar cada preset;
  - el jugador no puede tocar las reglas;
  - plantillas visibles solo para su dueño.
- `editar.test.ts` (utilidades del asistente).
- e2e `mesas.spec.ts` en 3 vistas: un máster configura una mesa con cada preset y un jugador se une por invitación y por código.

---

## Fase 3 · Glosarios del máster

**Qué hace**
- **Habilidades**: costo en un recurso (p. ej. «5 de Maná») y nota.
- **Razas**: puntos sugeridos que precargan la creación del personaje, e imagen.
- **Ítems**:
  - tier, ranura, peso, descripción y efectos;
  - **modificadores** a estadísticas, secundarias, armor class, máximos de recursos o habilidades;
  - habilidades que otorga equipado, imagen y filtro por tier.
- **NPC**: foto, raza, nivel, estadísticas, historia, lo que saben los jugadores, sus conocidos y sus pertenencias. Solo el máster los ve.
- **Notas** privadas del máster.
- **Entregar**:
  - ítems con cantidad y habilidades a varios personajes y NPC a la vez;
  - una sola operación atómica: si algo falla, no se entrega nada.
- **Dar XP** a varios a la vez, con aviso de subida de nivel.
- **Misiones**: crear, asignar a personajes y marcar pendiente, completada o incumplida.
- **Panel del máster**:
  - el grupo con barras de recursos calculadas por el motor;
  - aprobaciones pendientes;
  - habilidades listas para mejorar (por veintes);
  - acciones rápidas: Entregar, Dar XP y Nueva misión.

**Dónde está:** `src/features/glosarios`, `db/migrations/0004_glosarios.sql`.

**Cómo verificarlo** (necesitas un personaje aprobado: ver fase 4)
1. Como máster, crea una habilidad, una raza con puntos, un NPC y una nota.
2. Crea el ítem «Espada de hueso»:
   - ranura Arma principal;
   - modificador Fuerza +2;
   - y que otorgue la habilidad que creaste.
3. En el **Panel** → **Entregar** → elige el personaje y la espada con cantidad 1 → **Revisar entrega** → **Confirmar**.
4. **Dar XP**: 17.750 al personaje. Ves el aviso «¡… subió a nivel 5!».
5. Crea una misión y asígnala.
6. Como jugador:
   - ves la misión y la espada en tu inventario;
   - **no** ves los NPC ni las habilidades que no tienes.

**Pruebas:** `juego.test.ts`:
- **Matriz de permisos** de los glosarios para máster, jugador y extraño.
- **Entrega atómica**: con un ítem inválido no se entrega nada.
- Eventos, XP, nivel 5 con 17.750 de XP y aviso de habilidad lista.

---

## Fase 4 · Personaje

**Qué hace**
- **Creación en 4 pasos**:
  1. Identidad (raza que precarga los puntos).
  2. **Reparto** con «Te quedan X puntos», botones − y + accesibles y, si hay secundarias, cada par con «Repartir 2× FUE = 24 (llevan 22)».
  3. Secundarias (5e: competencias; libres: lista propia) y debilidades.
  4. Revisión con la hoja calculada → **Enviar a aprobación**.
- **Estados**:
  - borrador;
  - en revisión (solo lectura, con «Retirar envío»);
  - **cambios pedidos** (banner con el comentario del máster);
  - aprobado.
- **Aprobaciones del máster**: ve la hoja completa y aprueba o pide cambios con un comentario. Al aprobar el primero, las reglas de la mesa quedan fijas.
- **Hoja con pestañas**:
  - **General**: recursos con gasto y recuperación atómicos, estadísticas, armor class, buffs, debilidades y, para el máster, los máximos de los recursos.
  - **Habilidades**: +1 veinte y «lista para mejorar»; las que da el equipo aparecen marcadas.
  - **Equipo**: ranuras; al tocar una se ven los objetos compatibles y la base valida la ranura.
  - **Inventario y baúl**: pesos y objetos sueltos propios.
  - **Misiones**, **Información** (notas), **Conocidos**, **Secundarias** y **Negocio** (comisión de los Susurradores).
- **Grupo**: nombre, título, retrato y nivel de cada personaje. No muestra la hoja ajena.
- El máster abre la hoja de cualquier personaje desde el Panel.
- **Tiempo real**: los cambios de otra sesión refrescan la pantalla. Cada tabla avisa por NOTIFY y la API reenvía el aviso por SSE solo a los miembros de esa mesa.

**Dónde está:** `src/features/personaje`, `db/migrations/0005_personaje.sql` y `0006_tiempo_real.sql`.

**Cómo verificarlo** (el recorrido principal de la spec §14)
1. Como jugador, en la mesa Reminiscencia: **Crea tu personaje** «Sebastián» → el reparto ya está en 12 → **Guardar y seguir** → **Seguir a la revisión** → **Enviar a aprobación**.
2. Como máster: en **Aprobaciones**, escribe un comentario → **Pedir cambios**.
3. Como jugador: ves el banner. Agrega un título y reenvía.
4. Como máster: **Aprobar**. Crea y entrega la «Espada de hueso» (fase 3).
5. Como jugador: en **Equipo**, toca Arma principal → **Equipar**. En **General**:
   - Fuerza muestra **+3**;
   - Ataque muestra **d20 + 4**.
6. Como máster: **Dar XP** 17.750.
7. Como jugador: aparece el sigilo **«¡Subiste a nivel 5!»**. Luego, en Vida, cantidad 5 → **Daño sufrido +** → queda en **15 / 20**.
8. Prueba el baúl en **Inventario** (el objeto se desliza a su nueva lista), los veintes en **Habilidades** y una venta en **Negocio**.

**Pruebas:**
- `juego.test.ts`:
  - creación con todo en 12;
  - reparto inválido rechazado en la base;
  - pedir cambios, reenviar y aprobar (bloquea las reglas);
  - el jugador no puede aprobarse ni cambiar puntos en revisión;
  - entrega, equipar con validación de ranura e intercambio;
  - baúl que junta montones;
  - recursos atómicos (el gasto no baja de 0);
  - buffs, veintes y mejora, negocio;
  - conocidos, notas, misiones y expulsión que archiva.
- `estado.test.ts` (FUE 3, Ataque d20 + 4, nivel 5, Vida 15/20 desde filas de la base).
- e2e `recorrido.spec.ts` en 3 vistas: el recorrido completo, y además axe en cada pestaña del jugador y cada página del máster.

---

## Fase 5 · Pulido y producción

**Qué hace**
- **Animaciones con GSAP**, solo transform y opacidad, de 150 a 350 ms:
  - fundido al cambiar de pantalla;
  - listas escalonadas;
  - cifras de recursos que cuentan;
  - **Flip** al mover objetos entre inventario y baúl;
  - **sigilo de subida de nivel dibujado con DrawSVG** (se puede saltar).
- Los toasts entran deslizándose con una animación CSS: así GSAP no pesa en la primera pantalla.
- Con «reducir movimiento» del sistema, las animaciones duran 0.
- **Accesibilidad (WCAG 2.2 AA)**:
  - etiquetas en todos los campos y errores anunciados;
  - foco visible y enlace «Saltar al contenido»;
  - diálogos nativos que atrapan el foco;
  - región `aria-live` para avisos;
  - zonas táctiles de 44 px como mínimo;
  - sin scroll horizontal a 320 px.
- **Rendimiento**:
  - cada pantalla se carga al visitarla;
  - el front no incluye base de datos ni SDK de terceros: solo habla con `/api`;
  - Lighthouse en celular sobre el build de producción: **Rendimiento 90–91, Accesibilidad 100, Buenas prácticas 100, SEO 100** (medido en /entrar y /registro antes de la migración; desde entonces el paquete solo se achicó, porque salió supabase-js).
- **Producción**:
  - API en Railway (`.railway/railway.ts`):
    - migración antes de cada versión;
    - chequeo de salud;
    - espera a que el CI pase.
  - Pages Function que reenvía `/api/*` con el secreto compartido.
  - Correos con Resend: código de 6 dígitos, cambio de correo y enlace de recuperación.
  - Cabeceras de seguridad (CSP sin dominios externos, HSTS…).
  - PWA instalable (manifest e íconos).
  - Workflows:
    - **CI**, con un job extra sobre Postgres real;
    - **despliegue** del front cuando el CI pasa;
    - **backup** semanal cifrado con `pg_dump`.
  - Guía paso a paso en `docs/DESPLIEGUE.md`.

**Cómo verificarlo**
1. Recorre la fase 4 y mira las animaciones. En el sistema, activa «reducir movimiento» y recarga: todo sigue funcionando sin animaciones.
2. Navega solo con el teclado (Tab, Enter, Escape para cerrar diálogos).
3. Zoom al 200 % o ventana de 320 px de ancho: no hay scroll horizontal.
4. Build de producción servido junto con la API, como quedará publicado:
   ```bash
   pnpm preview      # http://localhost:4173
   ```
   Corre Lighthouse (modo celular) sobre `http://localhost:4173/entrar`.
5. Para la URL pública: sigue `docs/DESPLIEGUE.md` con tus cuentas y su lista de verificación en staging.

**Pruebas:**
- axe sin violaciones serias ni críticas en todas las e2e;
- `estrecho.spec.ts`;
- `server/test/pages-proxy.test.ts` (la Pages Function);
- `server/test/correo.test.ts` (Resend y plantillas);
- el CI corre las pruebas de la API y las migraciones sobre un Postgres real.

---

## Migración a Cloudflare Pages + Railway + Postgres

**Qué cambió**
- **Sale Supabase y todo lo de Docker.** Las piezas que daba Supabase ahora son propias, en `server/`:
  - Auth, PostgREST, Realtime, Storage y Edge Functions pasan a una API Node (Hono) en Railway, con Postgres de Railway;
  - las imágenes se guardan en Postgres;
  - los correos salen por Resend.
- **Sale el celular**: del registro, la base, las pantallas, la política de datos y las pruebas.
- **El 2FA es opcional** y se maneja en Ajustes. La base ya no exige `aal2`: la API solo abre la sesión completa después del código, cuando la cuenta lo tiene.
- **Un solo modo local**: `pnpm dev` levanta la API real con PGlite en disco. Desaparece el modo «todo en el navegador» con una pestaña a la vez: en local corre el mismo código que en producción y se puede jugar con dos navegadores a la vez.
- Las reglas del juego, las RPC, las políticas RLS y las pantallas de mesa no cambiaron.

**Cómo verificarlo**
1. `pnpm dev` y recorre la fase 1 (registro sin celular, 2FA desde Ajustes).
2. Abre la misma mesa en dos navegadores (uno normal y otro de incógnito): lo que hace uno aparece solo en el otro.
3. `pnpm preview`: el front compilado y la API en `http://localhost:4173`, como en producción.
3b. Con tu Postgres: crea una base vacía `grimorio`, copia `.env.local.example` como `.env.local` con tu clave y corre `pnpm dev`; la terminal debe decir `base: Postgres`. Repite los pasos 1 y 2.
4. Para publicar: `docs/DESPLIEGUE.md` y su lista de verificación.

## Lo que no se pudo verificar aquí y queda para el primer despliegue

- **Despliegue real**: el de Railway y Cloudflare, la Pages Function en el runtime de Cloudflare, la entrega de correos con Resend y `railway config apply`. Crear esas cuentas es tuyo.
- **Lo que sí se probó**:
  - la API completa sobre PGlite y sobre PostgreSQL 16 real;
  - el arranque en modo producción, con el secreto y con un fallo del correo;
  - el comando de migración;
  - la Pages Function con un `fetch` simulado;
  - las 13 e2e contra la API real.
- **Node 26** no se pudo probar aquí: todo lo anterior se corrió con Node 24.22, el mínimo que pide el proyecto. El CI usa Node 26.

## Diferencias con la spec (decididas al construir)

- **Formularios** con estado de React y validación propia en vez de React Hook Form. **Diálogos** con `<dialog>` nativo en vez de Radix: es accesible y pesa menos.
- **Imágenes** a WebP con el canvas del navegador en vez de `browser-image-compression`. Todos los íconos son propios (sin Lucide).
- **Notas** en texto con saltos de línea, sin interpretar markdown.
- **Pruebas de base de datos** en Vitest, a través de la API, sobre PGlite y también sobre Postgres real, en vez de pgTAP.
- **Infraestructura** (decisión del 10 de diciembre): Cloudflare Pages + Railway + Postgres en vez de Supabase. Sin celular y con 2FA opcional. Ver `docs/superpowers/specs/2026-12-10-migracion-railway-design.md`.
- **Eventos**: se agregaron los tipos `submitted`, `member_removed` y `mission`.
- **Celular**: la barra inferior tiene 4 accesos y «Más». Los tiers se ordenan con botones (sin arrastrar). Las grillas usan breakpoints, no container queries.
- **Sin optimismo**: los cambios se confirman con la base y luego se refresca. Sin conexión se muestra el aviso «Sin conexión», pero los botones no se deshabilitan.
- **Desarrollo local**: la API real con PGlite en disco; los correos van al Buzón dev, que solo existe con `DEV_TOOLS=1` y nunca en producción.

---

## Modificaciones (12 de diciembre de 2026)

Implementan la especificación aprobada `docs/superpowers/specs/2026-12-12-modificaciones-design.md` con las 15 decisiones que confirmaste. Donde esta sección contradice a las fases 0–5 (por ejemplo, las reglas ya no quedan fijas al aprobar el primer personaje, y la pestaña Negocio pasó a la sección Negocios), manda esta. El plan técnico está en `docs/superpowers/plans/2026-12-12-modificaciones.md`. Cada fase es un commit en la rama `modificaciones` y trae su migración, sus pruebas de base y sus pantallas.

| Fase | Commit | Migración | Objetivos |
| --- | --- | --- | --- |
| 1 · Base común | `e6eb9e7` | — | 1–5: buscador en listas, editor de imágenes, subida segura, colores con nombre, tarjetas del Panel |
| 2 · Gobierno de la mesa | `855962d` | `0007_gobierno.sql` | 6–9: mesa cerrada, varios másteres, reglas editables, historial |
| 3 · Asistente | `d595b78` | `0008_config_v2.sql` | 10–16: abreviaturas, paleta, tabla 1–30, logos de ranura, negocio fuera, categorías, estados y moneda |
| 4 · Turnos y efectos | `72c128a` | `0009_efectos_turnos.sql` | 17–20: motor de efectos, turnos, buffos del máster, armor class editable |
| 5 · Ítems e intercambios | `96bb866` | `0010_items_inventario.sql` | 21–23: formulario por categoría, entrega del máster, dinero e intercambios |
| 6 · Habilidades | `952c96a` | `0011_habilidades.sql` | 24–27: activas y pasivas, evoluciones, buscar o crear, Usar habilidad |
| 7 · Grupos y negocios | `224c189` | `0012_grupos_negocios.sql` | 28–29: grupos y negocios durante el juego |
| 8 · Hoja como el Excel | `01a3fdd` | — | 30–31: pestaña General y Equipamiento |

**Para verificar:** `pnpm dev`, dos navegadores (máster y jugador), una mesa con Reminiscencia y un personaje aprobado. Las migraciones se aplican solas al arrancar la API. Si ya tenías datos, no hay que rehacer nada: todo se pasa a la versión nueva.

### Fase 1 · Base común (objetivos 1–5)

**Qué hace**
- **Buscador en las listas largas** (ranura, modificadores, habilidades, categorías): se escribe y filtra sin tildes; Enter elige la primera coincidencia.
- **Editor de imágenes** en avatar, retrato, ítems, razas, NPC, logos e íconos: mover, zoom con rueda, botones o teclado, voltear y centrar. El retrato recorta 3:4 y lo demás, cuadrado.
- **Subida segura**: solo PNG, JPEG o WebP de hasta 15 MB. La API decodifica cada imagen y la guarda de nuevo como WebP desde los píxeles (decisión 14), así que un archivo dañado o con contenido escondido se rechaza o queda limpio.
- **Selector de color** con cuadro de saturación y brillo, código hex y nombre.
- **Panel**: toda la tarjeta del personaje abre su hoja.

**Cómo verificarlo**
1. Ítems → Nuevo ítem → en «Ranura» escribe «arm» y elige con Enter.
2. Cambia tu retrato: aparece el editor; arrastra, haz zoom y pulsa «Usar imagen».
3. Renombra un `.txt` a `.png` y súbelo: el editor dice que el archivo no es una imagen válida.
4. Panel: haz clic en cualquier parte de la tarjeta de un personaje.

### Fase 2 · Gobierno de la mesa (objetivos 6–9)

**Qué hace**
- **Cerrar mesa** entre sesiones (botón del máster en la barra lateral). Con la mesa cerrada todos ven un aviso; los jugadores solo miran. Los másteres siguen preparando NPC, ítems, habilidades, razas, notas y misiones, pero no tocan personajes (decisión 1). La base lo hace cumplir.
- **Varios másteres.** Solo el máster principal nombra o quita másteres y cede la mesa (decisión 2). Para ceder, escribe el nombre de la mesa; quien cede queda como co-máster (decisión 3).
- **Reglas editables** en cualquier momento. Antes de guardar se ve el impacto: niveles que cambian, ítems que vuelven al inventario y personajes que quedan «por ajustar». Esos personajes conservan sus puntos (decisión 4) y el máster los marca como revisados.
- **Historial**: cada cambio de personajes, inventario, habilidades, notas, efectos, intercambios y reglas, con quién y cuándo. Se filtra por persona, tipo y fecha. Cada cambio se puede **Editar** o **Revertir**; si después cambió otra cosa en lo mismo, avisa y deja forzar.

**Cómo verificarlo**
1. Máster: «Cerrar mesa». Jugador: la hoja y sus botones quedan deshabilitados. Máster: crea un NPC (se puede). Abre la mesa otra vez.
2. Miembros: «Hacer máster» al jugador y luego «Quitar como máster». Con dos másteres, «Ceder mi rol de máster principal».
3. Reglas: sube los puntos totales y guarda. El diálogo avisa qué personajes quedan «por ajustar», y la hoja lo muestra.
4. Jugador: gasta vida. Máster: Historial → «Lira: gastó 3 de Vida» → Revertir.

### Fase 3 · Asistente de la mesa (objetivos 10–16)

**Qué hace**
- **Abreviaturas** en las secundarias (Estamina → EST).
- **Colores con nombre** para recursos y tiers: Rojo, Azul, Verde, Amarillo, Morado y «Nuevo…», que guarda el color en la paleta de la mesa.
- **Tabla de bonificador completa** de 1 a 30 debajo de la opción elegida; con rangos marca en rojo los valores sin rango.
- **Logo propio** en cada ranura (con el editor), que se ve en el Equipamiento.
- **El negocio sale del asistente**: ahora está en «Negocios» (fase 7).
- **Pasos nuevos**:
  - Categorías: 18 por defecto, cada una con su tipo de formulario (equipable, consumible, documento o común);
  - Estados alterados: 10 por defecto, con color y daño por turno opcional (Envenenado −2 de Vida);
  - Moneda: denominaciones definidas por el máster, por defecto Oro 100, Plata 10 y Cobre 1.
- **El saldo se guarda en la unidad mínima** (decisión 8), así que nunca hay redondeos.

**Cómo verificarlo**
1. Reglas → Secundarias: cada una tiene «Abreviatura».
2. Reglas → Principales → «Rangos personalizados»: borra un rango y mira los valores en rojo.
3. Reglas → Recursos → «Nuevo…»: crea «Turquesa»; aparece también en los tiers.
4. Reglas → Moneda: agrega «Platino 1000»; el ejemplo muestra el desglose.

### Fase 4 · Turnos y efectos (objetivos 17–20)

**Qué hace**
- **Motor de efectos**: sube o baja una estadística, recupera o resta un recurso, y aplica o quita un estado. La cantidad es fija o de un dado, y dura N turnos del afectado (decisión 5), hasta el fin del combate o hasta que el máster lo quite. La hoja muestra una franja «Efectos activos» («FUE +2 · 2 turnos · por Furia»).
- **Turnos**, para todos. El máster inicia el combate y elige participantes. Cada uno escribe lo que sacó en su d20 o usa el **dado virtual** (decisión 6), y el máster tira por los NPC.
  - Los empates se desempatan con otro d20, las veces que haga falta.
  - «Siguiente turno» descuenta duraciones y aplica el daño por turno.
  - «Terminar» pregunta qué hacer con los efectos que siguen.
- **Dado justo**: tira el servidor con un generador criptográfico y rechazo de sobrantes, así que cada cara sale 1 de cada N. Cada tirada virtual queda en los avisos.
- **Buffos solo del máster** (Aplicar efecto en la hoja, en el Panel y en cada NPC). Los buffos que ya existían se pasaron a efectos sin duración.
- **Armor class editable**: el máster cambia la base y suma un ajuste con motivo, también en los NPC. La tabla muestra Base, Estadística, Competencia, Ítems, Buffo, Habilidad, Ajuste y Total.

**Cómo verificarlo**
1. Hoja del jugador → «Aplicar efecto» → FUE +2 por 2 turnos. El jugador lo ve en la franja y no puede quitarlo.
2. Turnos → Iniciar combate con el jugador y dos NPC. El jugador pulsa «Dado virtual»; el máster pulsa «Tirar d20 para los NPC». Si hay empate, aparece el desempate.
3. «Siguiente turno» hasta que el efecto se acabe. Con Envenenado, la vida baja al empezar el turno del afectado.
4. Armor class → Editar → Ajuste −1, motivo «Armadura rota».

### Fase 5 · Ítems, inventario e intercambios (objetivos 21–23)

**Qué hace**
- **Formulario de ítem por categoría.** Se quitó «Efectos» y su texto pasó a la descripción.
  - Campos comunes: imagen, categoría con «Nueva categoría», tier, peso, **Valor** en monedas (decisión 9) y descripción.
  - Equipable: ranura, modificadores, habilidades y **conjunto**.
  - Consumible: usos y efectos al usarlo, con dados.
  - Documento: contenido, imagen y habilidades que enseña al leerlo.
- **Conjuntos** con bono cuando todas sus piezas están equipadas (decisión 10).
- **Usar** consumibles: pide la tirada o usa el dado virtual, gasta un uso y desaparece al agotarse. **Leer** documentos.
- **Solo el máster entrega**:
  - «Entregar ítem» busca en el glosario o crea «lo que escribiste»;
  - los jugadores ya no agregan objetos;
  - los objetos escritos a mano siguen y se pasan al glosario con un botón.
- **Dinero** desglosado en el Inventario. El máster da o quita, a uno en la hoja o a varios desde el Panel.
- **Intercambios** entre jugadores con **contraofertas** (decisión 13): regalo, venta o trueque. Todo se mueve en una sola operación que revisa antes cantidades y saldos. Lo equipado no se ofrece.

**Cómo verificarlo**
1. Ítems → Poción (consumible) con «Recuperar 2d4+2 de Vida». Entrégala desde el Inventario del jugador.
2. Jugador: «Usar» → escribe 15 → «Ese número no puede salir con esos dados». Escribe 6 → la vida sube.
3. Máster: «Dar o quitar» 1 oro. Jugador A: «Intercambiar» → da la poción y pide 5 plata. Jugador B: «Contraofertar» → A acepta. Los saldos y los inventarios cambian a la vez.

### Fase 6 · Habilidades (objetivos 24–27)

**Qué hace**
- **Activa o pasiva.**
  - Una activa tiene costo, dado de activación (d20 por defecto) y mínimo, y dice a quién afecta.
  - Sus efectos pueden depender del resultado («10 a 14: FUE +2 por 2 turnos»).
  - Una pasiva suma sola sus buffos a la hoja.
- **Evoluciones en árbol**: «Evoluciona de» con varias habilidades, una pestaña «Árbol» y «Evolucionar» del máster en la hoja. La base impide ciclos.
- **Buscar o crear**: el glosario empieza con «Crear habilidad» y el buscador; si no encuentra, ofrece «Crear «lo que escribiste»». Lo mismo en el formulario de ítem.
- **Usar habilidad** paso a paso: a quién, la tirada (con su bono al dado), las tiradas de los efectos y confirmar.
  - Si no alcanza el recurso, no deja.
  - **Si la tirada falla, el costo se cobra igual** (decisión 7).
  - Un 20 natural suma al contador, y jugador y máster lo corrigen con + y −.

**Cómo verificarlo**
1. Habilidades → «Furia», d20, mínimo 10, cuesta 3 de Maná, con la tabla de la spec. Entrégala.
2. Jugador: Usar → 7: «No llegó al mínimo… el costo se cobra igual»; el Maná baja 3.
3. Usar → 16 y 1d4+2 = 5: FUE +5 en la franja de efectos.
4. Crea «Furia II» que «Evoluciona de» Furia. En la hoja, el máster pulsa «Evolucionar».

### Fase 7 · Grupos y negocios (objetivos 28–29)

**Qué hace**
- **Grupos**, para todos: ícono, nombre, descripción, líder, colíderes e integrantes.
  - Un jugador crea y queda como líder; invitar pide aceptar.
  - Un NPC entra cuando el líder lo propone (de sus Conocidos) y el máster acepta (decisión 11).
  - Si el líder se va, lo reemplaza el colíder más antiguo.
  - La vista «Grupo» ahora se llama **Compañeros**.
- **Negocios** durante el juego.
  - El máster los crea, edita y borra; un jugador propone y el máster aprueba (decisión 12).
  - Se definen involucrados (personajes, NPC o grupos, cuyos dueños y socios suman 100 %), comisión por venta, mantenimiento y cobros (fijos, porcentaje o tirada, cada cuánto, quién paga y quién recibe, con ítems o servicio).
  - Las ventas van a un libro.
- **Cerrar periodo** muestra el cálculo: ventas, comisión, cobros, mantenimiento y, si está activo, el rendimiento (d100 + días como en la Guía del Dungeon Master). El resultado se reparte por participación al confirmar.
- Las ventas del módulo viejo se pasaron a un negocio por personaje, ya cerradas, sin perder nada.

**Cómo verificarlo**
1. Jugador: Grupos → Crear «Los Cuervos» → invitar a otro jugador, que acepta. Proponer un NPC (agrégalo antes a Conocidos); el máster lo acepta.
2. Máster: Negocios → «Taberna El Grifo»: el jugador 60 % y el grupo 40 %, mantenimiento 10 oro por semana y comisión 5 %.
3. Jugador: registra una venta de 2 oro. Máster: Cerrar periodo → 7 días → Calcular → Confirmar: los saldos cambian 60 a 40.

### Fase 8 · Hoja como el Excel (objetivos 30–31)

**Qué hace**
- **General**:
  - tablas de principales y de los dos grupos de secundarias, con Base, Bonificador, Competencia, Equipo, Buff y Suma al dado;
  - al centro, el retrato con título y los recursos sin bloque propio (Maná);
  - a la derecha, identidad, competencia y XP, Armor class, las tiradas (Ataque) y Vida y Cordura con sus controles.
  - En celular se apila y usa abreviaturas, sin scroll horizontal.
- **Equipamiento**: una tarjeta por ranura con logo, «Ranura: Ítem», descripción y lo que suma («+2 FUE»); las vacías se ven atenuadas. Al hacer clic se abre el detalle: imagen, categoría, tier, peso, valor, modificadores, habilidades y el conjunto con sus piezas equipadas. Desde ahí se desequipa o se cambia.

**Cómo verificarlo**
1. Hoja → General en escritorio y en el celular (o en el modo responsive del navegador).
2. Hoja → Equipo → clic en la ranura con un ítem → Desequipar.

### Decisiones al construir las modificaciones

- **El cierre de periodo se calcula solo en la base** (`preview_close_period` y luego `close_period`), no en TypeScript espejo: así la vista previa, con sus tiradas virtuales, es exactamente lo que se aplica. Si alguien registra una venta entre la vista previa y la confirmación, la base pide recalcular.
- **Los cobros con tirada** se tiran en el servidor al calcular el cierre. Los ítems de un cobro llegan a quien recibe cuando es un personaje o NPC. El dinero de un grupo se reparte a partes iguales entre sus personajes.
- **Un líder solo propone NPC de sus Conocidos**, porque los NPC son secretos del máster.
- **Las pasivas** suman sus buffos fijos y sin duración. En la hoja van en la columna Buff, y en el AC, en su columna «Habilidad».
- **El historial no registra** el caché de buffos (`characters.buffs`, que ahora es la suma de los efectos): se revierte el efecto, no la suma.
- **Varias consultas que eran de un solo personaje** (efectos, intercambios, combate) se actualizan en tiempo real con las tablas nuevas, que se agregaron al puente de Realtime.
