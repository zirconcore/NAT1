# Modificaciones (31 objetivos, 8 fases) — plan de implementación

> Spec: `docs/superpowers/specs/2026-12-12-modificaciones-design.md` (aprobada, con las 15 decisiones).
> Rama: `modificaciones` (sale de `migracion-railway`). Entrega: todo junto al final + FASES.md.
> Ejecutar en orden. Al cerrar cada fase: `pnpm typecheck`, `oxlint`, `pnpm test`, e2e afectadas, commit `feat(fase N): …`.
> Entorno: `export PATH=/opt/node24/bin:$PATH`; pnpm 12 vía `npx --yes pnpm@12`; e2e con Chrome (`unset CI`).

## Restricciones globales

- Nada de datos perdidos: toda columna o config que cambia trae migración (SQL en `db/migrations/00NN_*.sql`; config jsonb a v2 en SQL y en TS).
- Permisos en la base (RLS y RPC `security definer` con `public.fail('CLAVE')`), nunca solo en la pantalla. Cada clave nueva se traduce en `src/lib/errors.ts`.
- Tablas nuevas llevan `mesa_id` (el tiempo real y el historial lo usan) y quedan conectadas solas por `app_meta.conectar_avisos()`.
- Español en la interfaz; accesible (labels, teclado, aria); sin scroll horizontal a 320 px.
- Dados virtuales: `public.roll_die(sides)` en SQL con `extensions.gen_random_bytes` + rechazo (uniforme). Nunca `Math.random` para tiradas.
- Monedas: saldo `bigint` en la denominación menor (valor 1).

## Fase 1 · Piezas compartidas (obj. 1–5)

1. `src/ui/Combobox.tsx`: combobox ARIA (input role=combobox, listbox, aria-activedescendant), filtro sin acentos, teclado (↑↓ Enter Esc), opción `onCreate` («Crear «texto»» primera), `MultiCombobox` con chips. Tests de componente.
   Reemplazar selects de: Items (ranura, modificador target, habilidades), Acciones (entregar), y los nuevos.
2. `src/ui/ImageEditor.tsx` + integrar en `ImagePicker`: arrastrar (pointer), zoom (slider + botones, 1–4×), voltear H/V, teclado (flechas, +/−), aspecto por uso (`cuadrado` 512×512, `retrato` 600×800). Salida WebP desde canvas. Valida tipo (png/jpeg/webp) y decodificación (`createImageBitmap`) antes de abrir.
3. Servidor (`server/src/rutas/archivos.ts`): con `sharp` decodifica y re-codifica a WebP (`limitInputPixels`, rota EXIF, sin metadatos); si no decodifica → 415 `INVALID_IMAGE`. Sigue el olfateo de bytes y `nosniff`. Test con imagen válida, corrupta y con bytes extra.
4. `src/ui/ColorPicker.tsx`: cuadro S/V + barra de tono + hex + nombre; `ColorSelect` (muestras con nombre + «Nuevo…»). Texto claro/oscuro por contraste.
5. Panel (`src/features/glosarios/Panel.tsx`): tarjeta entera es `Link`; quitar «Ver hoja de…»; botones internos con `stopPropagation`/fuera del link.

## Fase 2 · Gobierno de la mesa (obj. 6–9) — `0007_gobierno.sql`

6. `mesas.closed_at timestamptz`. RPC `set_mesa_open(p_mesa, p_open)` (cualquier máster) + evento. Trigger `app_meta.bloqueo_mesa_cerrada()` BEFORE I/U/D en tablas de personaje (characters, holdings, character_skills, relationships, notes con character_id, secondary_skills, weaknesses, business_entries, xp_entries, mission_assignments y las nuevas de juego) → `fail('MESA_CERRADA')`. Bypass: `current_setting('app.sistema', true) = 'on'` (borrar cuenta). Mesa inexistente = abierta (cascadas). Front: `ctx.cerrada`, aviso fijo, botón en cabecera, acciones deshabilitadas.
7. Co-másteres: `mesas.master_id` = máster principal. RPC `set_member_master(p_mesa, p_user, p_master bool)` y `transfer_mesa(p_mesa, p_user, p_confirm_name)` solo dueño; el que cede queda master. Revisar usos de `mesa_master()`/`master_id` (eventos a todos los másteres). Miembros.tsx: botones.
8. Editar reglas: quitar CONFIG_LOCKED (guard y RPC). `update_config` recalcula: desequipa ítems de ranuras borradas, marca `characters.por_ajustar=true` si no cumple `points_valid` o tiene claves que ya no existen. Front: `impactoCambio(viejo, nuevo, personajes)` puro (tests) + diálogo de impacto. Botón «Marcar revisado» (máster).
9. Historial: `public.historial(id, mesa_id, actor_id, character_id, tabla, fila_id, op, antes, despues, created_at, revertido_at, revertido_por)`; trigger AFTER I/U/D `app_meta.registrar_historial()` en tablas auditadas (lista en `app_meta.tablas_auditadas`), ignora cambios solo de `updated_at`. RLS: solo másteres. RPC `revert_change(p_id, p_forzar)` (conflicto si el estado actual ≠ `despues` en esas columnas) y `edit_change(p_id, p_valores jsonb)`. Pantalla `Historial` (máster): filtros jugador/tipo/fecha, diff legible, Editar/Revertir.

## Fase 3 · Asistente (obj. 10–16) — config v2 + `0008_config_v2.sql`

Config v2 (`src/domain/rules/config.ts` + `migrarConfig(v1)` en TS y SQL):
- secundarias `{key,name,abbr}`; `palette: {key,name,hex}[]` (rojo, azul, verde, amarillo, morado + los de tiers/recursos existentes); recurso `color: <palette key>`.
- `equipmentSlots[].logo?: string` (ruta en mesa-assets `<mesa>/slots/<key>.webp`).
- `modules.business` desaparece del asistente (se conserva opcional para la migración de fase 7).
- `itemCategories: {key,name,kind:'equipable'|'consumible'|'documento'|'comun'}[]` (18 por defecto).
- `conditions: {key,name,description,color,perTurn?:{resource,amount}}[]` (10 por defecto).
- `currency: {key,name,abbr,value}[]` (por defecto Oro 100, Plata 10, Cobre 1).
- `validate_config` acepta v2; migración actualiza `mesas.config` y `templates.config`.
UI Asistente: abreviatura en secundarias; `ColorSelect` en recursos y tiers; tabla completa 1–30 en ambas opciones (marca huecos); logo de ranura (ImageEditor cuadrado); pasos nuevos/bloques: Categorías, Estados alterados, Monedas. Helpers puros con tests: `tablaModificadores(config, 1, 30)`, `formatoMoneda(config, cantidad)`, `desglose`.

## Fase 4 · Turnos y efectos (obj. 17–20) — `0009_efectos_turnos.sql`

- `effects(id, mesa_id, character_id, npc_id, target text /* stat:x | ac:x | resource:x | skill2:x | condition:x */, amount int, turns_left int null, until_combat_end bool, source_kind 'master'|'skill'|'item', source_id, source_label, created_by, created_at)`. Migrar `characters.buffs` a efectos del máster. Hoja: `buffs` = suma por target de efectos activos (+ pasivas en fase 6, + conjuntos en fase 5).
- RPC `apply_effect` / `remove_effect` (máster). Jugador solo lee los suyos. `roll_die(sides)`.
- `combats(id, mesa_id, status 'iniciativa'|'en_curso'|'terminado', round, current_index, created_by)`, `combat_participants(id, combat_id, mesa_id, character_id, npc_id, name, initiative, tiebreak, virtual, order_index)`. RPC: `start_combat(p_mesa, p_characters uuid[], p_npcs uuid[])`, `set_initiative(p_participant, p_value, p_virtual)` (jugador su PJ; máster todos), `roll_npc_initiatives(p_combat)`, `set_tiebreak(...)`, `begin_rounds(p_combat)` (falla si hay empates sin resolver), `next_turn(p_combat)` (fin de turno del actual: descuenta `turns_left` de SUS efectos, borra los 0; inicio del siguiente: daño por turno de sus estados), `end_combat(p_combat, p_quitar_temporales)`, `add_participant`/`remove_participant`/`move_participant`. Orden puro `ordenarIniciativa()` en TS (tests) espejo del SQL.
- Hoja: quitar panel de buffs del jugador; máster «Aplicar efecto» (hoja y Panel). Franja «Efectos activos».
- AC: `characters.ac_overrides jsonb` y `npcs.ac_overrides jsonb` `{key:{base?,ajuste?,motivo?}}`; RPC `set_ac_override`. `calcularHoja` devuelve desglose AC (base, estadística, competencia, ítems, buff, habilidad, ajuste, total).

## Fase 5 · Ítems e inventario (obj. 21–23) — `0010_items_inventario.sql`

- `items`: `category text`, `value bigint`, `uses int`, `on_use jsonb` (lista de EfectoSpec), `content text`, `content_image text`, `set_id uuid`; mover `effects` a la descripción y borrar columna. `item_sets(id, mesa_id, name, description, bonus jsonb [{target,value}])`; hoja suma bono si todas las piezas del set están equipadas.
- EfectoSpec (TS + validación SQL mínima): `{type:'recover'|'damage', resource, amount:Cantidad} | {type:'buff', target, amount:Cantidad, turns:Cantidad|null} | {type:'add_condition', condition, turns:Cantidad|null} | {type:'remove_condition', conditions:string[]}`; `Cantidad = {fixed:int} | {dice:'2d4', plus:int}`. Parser `parseDados()` con tests.
- `holdings.charges int`; RPC `use_item(p_holding, p_tiradas jsonb, p_virtual bool)`.
- Inventario: quitar inserción de objetos sueltos por jugadores; máster «Entregar ítem» con Combobox + «Crear «x»»; `convert_loose_holding`.
- Dinero: `characters.money bigint`, `npcs.money bigint`; RPC `give_money` (máster, +/−).
- `trades(id, mesa_id, from_character, to_character, status 'pendiente'|'aceptado'|'rechazado'|'cancelado', turn 'from'|'to', give jsonb, ask jsonb, history jsonb, created_at, updated_at)`; RPC `trade_inventory(p_character)` (lo intercambiable de otro PJ de la mesa), `propose_trade`, `counter_trade`, `accept_trade` (atómico, valida cantidades, no equipados, saldo), `reject_trade`, `cancel_trade`.

## Fase 6 · Habilidades (obj. 24–27) — `0011_habilidades.sql`

- `skills`: `kind 'activa'|'pasiva'`, `activation_die int default 20`, `activation_min int`, `target_mode 'self'|'one'|'many'|'group'`, `effects jsonb` (EfectoSpec[]), `outcomes jsonb` (`[{from,to,effects}]`).
- `skill_evolutions(mesa_id, from_skill, to_skill)` + trigger anti-ciclos (CTE recursiva). RPC `evolve_skill(p_character_skill, p_to)`. Vista Árbol.
- RPC `use_skill(p_character_skill, p_roll, p_virtual, p_targets jsonb, p_dados jsonb)`: mesa abierta, cobra costo siempre (falla `SIN_RECURSO` si no alcanza), total = tirada + dice_bonus, 20 natural suma veinte, elige fila por total, aplica efectos a objetivos, eventos. `adjust_twenty(p_cs, p_delta)` (dueño y máster).
- Pasivas: `buffs` de la hoja suma sus efectos `buff` sin duración (columna «Habilidad» en AC).
- Glosario: «Crear habilidad» arriba + buscador + «Crear «x»» al no encontrar.

## Fase 7 · Grupos y negocios (obj. 28–29) — `0012_grupos_negocios.sql`

- `groups(id, mesa_id, name, description, icon_path, created_by)`, `group_members(id, group_id, mesa_id, character_id, npc_id, role 'lider'|'colider'|'integrante', status 'activo'|'invitado'|'propuesto')`. RPC: `create_group`, `update_group`, `delete_group`, `invite_to_group`, `respond_group_invite`, `propose_npc`, `resolve_npc_proposal`, `add_npc_to_group` (máster), `remove_group_members(p_group, p_ids uuid[])`, `leave_group`, `set_group_role`; sucesión de líder. Storage: `mesa-assets/<mesa>/groups/<id>.webp` (líder o máster), lectura para miembros. Renombrar vista «Grupo» → «Compañeros».
- `businesses(id, mesa_id, name, kind, description, logo_path, status 'propuesto'|'activo'|'pausado'|'cerrado', commission_pct, maintenance, maintenance_period, performance_roll, proposed_by)`, `business_members(id, business_id, mesa_id, character_id|npc_id|group_id, role, share_pct)`, `business_charges(id, business_id, mesa_id, label, money bool, items jsonb, service text, amount_kind 'fijo'|'porcentaje'|'tirada', amount, pct, dice, frequency, payer, receiver)`, `business_ledger(id, business_id, mesa_id, kind, amount, items, note, actor_id, period_id)`, `business_periods(id, business_id, mesa_id, days, roll, summary jsonb, closed_at)`. RPC: `propose_business`, `approve_business`, `save_business`, `delete_business`, `record_sale`, `preview_close_period`, `close_period`. Cálculo puro `cerrarPeriodo()` en TS (tests) espejo del SQL; tabla DMG d100+días.
- Migrar `business_entries` → un negocio por personaje con su libro; quitar pestaña Negocio vieja.

## Fase 8 · Hoja como el Excel (obj. 30–31)

- General: 3 tablas (principales, secundarias 1 y 2) con Base/Bon./Comp./Equipo/Buff/Suma; retrato con título; identidad; competencia+XP; Armor class con desglose; recursos con base/gastado/total; Ataque; en celular apilado con abreviaturas.
- Equipamiento: tarjetas por ranura (logo, «Ranura: Ítem», descripción, resumen de bonos, conjunto); clic → diálogo detalle (desequipar/mover).

## Cierre

FASES.md (sección «Modificaciones» por fase con cómo verificar), README, DESPLIEGUE si cambia algo (sharp), e2e nuevas (`e2e/modificaciones.spec.ts`), zip.
