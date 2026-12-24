# Despliegue: Cloudflare Pages + Railway + Postgres

Grimorio en producción son tres piezas:

```
Navegador ──► Cloudflare Pages (front + Pages Function /api/*) ──► Railway: API Node ──► Railway: Postgres
```

- **Cloudflare Pages** sirve el front (`dist/`). La función de `functions/api/` reenvía `/api/*` a Railway y le agrega un secreto compartido.
- **Railway** corre la API (`node server/src/index.ts`) y el Postgres. Antes de cada versión nueva aplica las migraciones; si alguna falla, sigue la versión anterior.
- **Resend** envía los correos por HTTPS: código de verificación, cambio de correo y enlace de recuperación.

Hay que hacerlo una vez y toma alrededor de una hora. Primero se prepara todo y al final se verifica con la lista de la sección 9.

## 1. Cuentas y costos

| Servicio | Para qué | Costo a esta escala (menos de 50 personas) |
| --- | --- | --- |
| GitHub | Código, CI y backups | Gratis |
| Railway | API + Postgres | Plan **Hobby**: US$5 al mes, con US$5 de consumo incluidos. El plan Free (US$1 de crédito al mes) no alcanza para tener API y base encendidas todo el día. |
| Cloudflare | Pages (front y función) | Gratis |
| Resend | Correos | Gratis hasta 3.000 al mes y 100 al día |
| Dominio propio | Para que Resend pueda enviar a cualquier dirección | Unos US$10 al año |

- **Por qué Resend y no SMTP**: Railway bloquea SMTP (puertos 25, 465 y 587) en los planes Free, Trial y Hobby. Por eso los correos salen por la API HTTPS de Resend.
- **Por qué hace falta dominio**: sin un dominio verificado, Resend solo te deja enviarte correos a ti mismo.

## 2. El secreto compartido

La API rechaza cualquier petición que no traiga el secreto que pone la Pages Function. Genera uno y guárdalo en tu gestor de contraseñas; lo vas a pegar en Railway y en Cloudflare:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 3. Resend

1. Crea la cuenta en resend.com.
2. **Domains → Add domain** con tu dominio (por ejemplo `grimorio.tu-dominio.com`). Agrega en tu DNS los registros que te muestra (SPF y DKIM) y espera a que el dominio quede **Verified**.
3. **API Keys → Create API key** con permiso **Sending access**. Cópiala: es `RESEND_API_KEY`.
4. El remitente será `EMAIL_FROM`, por ejemplo `Grimorio <no-responder@grimorio.tu-dominio.com>`.

## 4. Railway

Puedes crear todo desde el panel (A) o declararlo con el archivo `.railway/railway.ts` (B). Las dos formas terminan igual.

### A. Desde el panel

1. **New Project → Deploy from GitHub repo** y elige el repositorio. Renombra el servicio a `api`.
2. En el proyecto: **+ New → Database → PostgreSQL**.
3. En el servicio `api` → **Variables**:

   | Variable | Valor |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (referencia a la base, por la red privada) |
   | `PROXY_SECRET` | el secreto de la sección 2 |
   | `RESEND_API_KEY` | la clave de Resend |
   | `EMAIL_FROM` | `Grimorio <no-responder@tu-dominio>` |
   | `APP_URL` | la dirección pública del front, por ejemplo `https://grimorio.pages.dev` (o tu dominio) |

4. En el servicio `api` → **Settings**:
   - **Build command**: `node --version`. La API corre TypeScript directo: no hay nada que compilar.
   - **Start command**: `node server/src/index.ts`.
   - **Pre-deploy command**: `node server/src/db/migrar.ts`.
   - **Healthcheck path**: `/api/salud`.
   - **Watch paths**: `server/**`, `db/**`, `package.json`, `pnpm-lock.yaml`.
   - Activa **Wait for CI**: Railway solo despliega si el CI de GitHub pasó.
   - **Networking → Generate Domain**: anota la URL (`https://api-….up.railway.app`); es `API_ORIGIN` para Cloudflare.

### B. Con infraestructura como código

1. En `.railway/railway.ts`, cambia `TU-USUARIO/grimorio` por tu repositorio.
2. Instala o actualiza la CLI de Railway a su última versión: el motor de IaC viene en la CLI (`npm i -g @railway/cli`, o `scoop install railway` en Windows).
3. Corre:

   ```bash
   railway login
   railway link                # elige el proyecto y el entorno
   railway config plan         # muestra qué va a crear o cambiar
   railway config apply
   ```

4. Las variables secretas quedan marcadas con `preserve()`: cárgalas una vez en el panel, como en A.3. Railway no incluye en el archivo los dominios que genera: haz el paso de **Generate Domain** en el panel.

### Versión de Node

Railpack lee la versión de `.node-version` (26) y de `engines` en `package.json` (mínimo 24). La API necesita Node 24 o más nuevo para correr TypeScript sin compilar.

## 5. Cloudflare Pages

1. **Workers & Pages → Create → Pages → Upload assets** (Direct Upload) y ponle un nombre, por ejemplo `grimorio`. GitHub Actions subirá cada versión con `wrangler`.
2. En el proyecto → **Settings → Variables and Secrets**, para **Production** (y **Preview** si usas staging):

   | Nombre | Tipo | Valor |
   | --- | --- | --- |
   | `API_ORIGIN` | Text | la URL de Railway del paso 4 (`https://api-….up.railway.app`) |
   | `PROXY_SECRET` | Secret | el mismo secreto que en Railway |

3. (Opcional) **Custom domains**: agrega tu dominio y actualiza `APP_URL` en Railway.
4. Crea un token en **My Profile → API Tokens** con el permiso **Cloudflare Pages: Edit**. Anota también tu **Account ID**.

## 6. GitHub

En **Settings → Environments**, crea `production` (y `staging`, si lo vas a usar).

| En cada Environment | Tipo | Valor |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secret | el token de Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | tu Account ID |
| `CLOUDFLARE_PAGES_PROJECT` | Variable | el nombre del proyecto de Pages (`grimorio`) |
| `DATABASE_PUBLIC_URL` | Secret | en Railway → Postgres → Variables → `DATABASE_PUBLIC_URL` (para el backup) |
| `BACKUP_PASSPHRASE` | Secret | una frase larga para cifrar los backups |

Los secretos viven solo aquí, en Railway y en Cloudflare. Nunca en el repositorio ni en el front.

## 7. Workflows

| Workflow | Cuándo | Qué hace |
| --- | --- | --- |
| `ci.yml` | push y pull request | Lint, tipos, pruebas, e2e en 3 tamaños y build. Además corre las pruebas de la API y las migraciones sobre un Postgres de verdad (el que trae la imagen de Ubuntu, sin contenedores). |
| `deploy.yml` | Cuando CI termina en verde en `main` o `staging` | Compila el front y lo sube a Pages junto con la Pages Function. |
| Railway | Push a la rama conectada | Espera al CI, migra la base y cambia de versión solo si `/api/salud` responde. |
| `backup.yml` | Domingos, o a mano | `pg_dump` de la base (datos e imágenes) cifrado con GPG, guardado 90 días como artefacto. |

### Restaurar un backup

1. Descarga el artefacto y descífralo:

   ```bash
   gpg -d grimorio.dump.gpg > grimorio.dump
   ```

2. En una base vacía, crea primero los dos roles que usan los permisos:

   ```bash
   psql "$DATABASE_PUBLIC_URL" -c "create role anon nologin; create role authenticated nologin;"
   ```

3. Restaura:

   ```bash
   pg_restore --no-owner -d "$DATABASE_PUBLIC_URL" grimorio.dump
   ```

## 8. Staging (opcional)

- **Railway**: en el proyecto, **Environments → New Environment → Duplicate production** con el nombre `staging`. Conéctalo a la rama `staging` y dale su propio `APP_URL` y su propio dominio.
- **Cloudflare**: los despliegues de la rama `staging` son *Preview*. Usan las variables de Preview, así que pon ahí el `API_ORIGIN` de staging.
- **GitHub**: el Environment `staging` con los mismos nombres de secretos.

## 9. Lista de verificación después del primer despliegue

- [ ] `https://TU-FRONT/api/salud` responde `{"ok":true}`.
- [ ] `https://TU-API.up.railway.app/api/auth/sesion`, sin pasar por Cloudflare, responde **403**: el secreto protege la API.
- [ ] **Registro**: llega el correo con el código de 6 dígitos, se verifica y entras directo a «Tus mesas». No se pide celular ni 2FA.
- [ ] **2FA desde Ajustes**:
  - el QR funciona con Google Authenticator, Aegis u otra app;
  - se muestran 8 códigos de respaldo;
  - al salir y volver a entrar, se pide el código.
- [ ] **Código de respaldo**: entra y desactiva el 2FA. Se puede activar de nuevo en Ajustes.
- [ ] **Recuperación**:
  - el enlace del correo abre `/restablecer`;
  - si la cuenta tiene 2FA, pide el código;
  - al guardar la contraseña nueva se cierran las otras sesiones.
- [ ] **Mesa en vivo**:
  - crea una mesa y únete desde otro navegador con el código;
  - las barras de recursos y los avisos se actualizan solos en el otro navegador.
- [ ] **Imágenes**: sube avatar, retrato e imagen de ítem con el editor. Un jugador no puede ver las imágenes de los NPC, pero sí los logos de ranura, los íconos de grupo y los logos de negocio. Un `.txt` renombrado a `.png` se rechaza. La API reprocesa las imágenes con `sharp`, que trae binarios para Linux x64: Railway lo instala solo con `pnpm install`, sin configurar nada.
- [ ] **Migraciones de las modificaciones** (0007–0012): al primer arranque se aplican solas. Abre una mesa que ya existía y revisa que Reglas muestre los pasos Categorías, Estados alterados y Moneda, y que la hoja de un personaje se vea igual que antes.
- [ ] **Turnos en vivo**: el máster inicia un combate y el jugador, en otro navegador, ve su tirada de iniciativa y el turno actual sin recargar.
- [ ] **Mesa cerrada**: con la mesa cerrada, el jugador no puede usar ítems ni habilidades.
- [ ] **Borrar cuenta** (pide la contraseña): la cuenta y sus archivos desaparecen.
- [ ] **Backup**: corre `backup.yml` a mano y revisa que el artefacto aparezca.
- [ ] **Lighthouse** del dominio real: Rendimiento ≥ 90 en celular.

## 10. Lo que se probó y lo que falta probar con tus cuentas

**Se probó al construir:**

- La API completa (cuentas, RLS, RPC, archivos y tiempo real) sobre PGlite y sobre **PostgreSQL 16 real**, incluido el LISTEN/NOTIFY de `pg`.
- El arranque en modo `production`:
  - exige todas las variables;
  - rechaza peticiones sin el secreto;
  - si el envío del correo falla, el registro no deja la cuenta a medias.
- El comando de migración que usa Railway, dos veces seguidas: la segunda no hace nada.
- La Pages Function, con un `fetch` simulado.
- Las 13 pruebas e2e contra la API real.

**Solo se puede comprobar con tus cuentas:**

- el despliegue real en Railway y en Cloudflare;
- la función corriendo en el runtime de Cloudflare;
- la entrega de correos con Resend;
- `railway config apply` (necesita la CLI de Railway actualizada).

Node 26 no estaba disponible al construir: todo se probó con Node 24.22, el mínimo que pide el proyecto. El CI usa Node 26. La lista de la sección 9 cubre lo que falta.
