-- Gobierno de la mesa (modificaciones, fase 2): abrir y cerrar la mesa, varios másteres,
-- reglas editables después de aprobar personajes e historial de cambios con editar y revertir.

-- ── Tipos de evento: la lista cerrada se reemplaza por un formato ────────────
alter table public.events drop constraint if exists events_kind_check;
alter table public.events add constraint events_kind_formato check (kind ~ '^[a-z_]{1,40}$');

-- Lo que antes iba al máster ahora llega a todos los másteres de la mesa.
create or replace function public.emit_event(p_mesa uuid, p_kind text, p_recipient uuid, p_payload jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is not null and p_recipient = (select master_id from public.mesas where id = p_mesa) then
    insert into public.events (mesa_id, actor_id, recipient_id, kind, payload)
    select p_mesa, auth.uid(), m.user_id, p_kind, coalesce(p_payload, '{}'::jsonb)
      from public.mesa_members m where m.mesa_id = p_mesa and m.role = 'master';
  else
    insert into public.events (mesa_id, actor_id, recipient_id, kind, payload)
    values (p_mesa, auth.uid(), p_recipient, p_kind, coalesce(p_payload, '{}'::jsonb));
  end if;
end $$;
revoke execute on function public.emit_event(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- ── Mesa abierta o cerrada ────────────────────────────────────────────────────
alter table public.mesas add column closed_at timestamptz;

create or replace function public.mesa_cerrada(p_mesa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select closed_at is not null from public.mesas where id = p_mesa), false)
$$;

-- Mesa de una fila cualquiera del juego (por mesa_id, personaje o misión).
create or replace function app_meta.mesa_de_fila(p_tabla text, p_fila jsonb) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  mesa uuid;
begin
  mesa := case when p_tabla = 'mesas' then public.try_uuid(p_fila ->> 'id') else public.try_uuid(p_fila ->> 'mesa_id') end;
  if mesa is null and p_fila ? 'character_id' then
    select c.mesa_id into mesa from public.characters c where c.id = public.try_uuid(p_fila ->> 'character_id');
  end if;
  if mesa is null and p_fila ? 'mission_id' then
    select m.mesa_id into mesa from public.missions m where m.id = public.try_uuid(p_fila ->> 'mission_id');
  end if;
  return mesa;
end $$;

-- Con la mesa cerrada nadie cambia nada de los personajes (decisión 1: los másteres sí preparan
-- NPC, ítems, habilidades y demás contenido). Las operaciones del sistema, como borrar una
-- cuenta, marcan app.sistema y pasan.
create or replace function app_meta.bloqueo_mesa_cerrada() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fila jsonb := to_jsonb(coalesce(new, old));
  mesa uuid;
begin
  if coalesce(current_setting('app.sistema', true), '') = 'on' then return coalesce(new, old); end if;
  -- Las notas propias del máster (sin personaje) son contenido que se puede preparar.
  if tg_table_name = 'notes' and fila ->> 'character_id' is null then return coalesce(new, old); end if;
  mesa := app_meta.mesa_de_fila(tg_table_name, fila);
  if mesa is not null and public.mesa_cerrada(mesa) then perform public.fail('MESA_CERRADA'); end if;
  return coalesce(new, old);
end $$;

-- ── Historial de cambios ──────────────────────────────────────────────────────
create table public.historial (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  -- Sin FK: el historial guarda también lo de personajes y filas que ya se borraron.
  character_id uuid,
  tabla text not null,
  fila_id uuid not null,
  op text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  antes jsonb,
  despues jsonb,
  revertido_at timestamptz,
  revertido_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index historial_mesa on public.historial (mesa_id, created_at desc);
create index historial_actor on public.historial (mesa_id, actor_id, created_at desc);
alter table public.historial enable row level security;
create policy historial_master on public.historial for select to authenticated using (public.is_master(mesa_id));

create or replace function app_meta.registrar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  viejo jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  nuevo jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  fila jsonb := coalesce(nuevo, viejo);
  mesa uuid;
begin
  if tg_op = 'UPDATE' and (viejo - 'updated_at') = (nuevo - 'updated_at') then return null; end if;
  mesa := app_meta.mesa_de_fila(tg_table_name, fila);
  -- Al borrar una mesa en cascada ya no hay dónde registrar.
  if mesa is null or not exists (select 1 from public.mesas where id = mesa) then return null; end if;
  insert into public.historial (mesa_id, actor_id, character_id, tabla, fila_id, op, antes, despues)
  values (
    mesa, auth.uid(),
    case when tg_table_name = 'characters' then public.try_uuid(fila ->> 'id') else public.try_uuid(fila ->> 'character_id') end,
    tg_table_name, (fila ->> 'id')::uuid, tg_op, viejo, nuevo
  );
  return null;
end $$;

-- Conecta el bloqueo de mesa cerrada y el historial a una tabla del juego. Las migraciones
-- siguientes la llaman para sus tablas nuevas.
create or replace function app_meta.vigilar_tabla(p_tabla text, p_bloqueo boolean default true) returns void
language plpgsql set search_path = '' as $$
begin
  if p_bloqueo and not exists (
    select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = p_tabla and g.tgname = 'bloqueo_mesa_cerrada'
  ) then
    execute format(
      'create trigger bloqueo_mesa_cerrada before insert or update or delete on public.%I for each row execute function app_meta.bloqueo_mesa_cerrada()',
      p_tabla
    );
  end if;
  if not exists (
    select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = p_tabla and g.tgname = 'registrar_historial'
  ) then
    execute format(
      'create trigger registrar_historial after insert or update or delete on public.%I for each row execute function app_meta.registrar_historial()',
      p_tabla
    );
  end if;
end $$;

select app_meta.vigilar_tabla(t) from unnest(array[
  'characters', 'holdings', 'character_skills', 'relationships', 'notes', 'secondary_skills',
  'weaknesses', 'business_entries', 'xp_entries', 'mission_assignments'
]) t;
-- La mesa misma se registra (reglas, código, apertura) pero no se bloquea: abrirla es un cambio.
select app_meta.vigilar_tabla('mesas', false);

-- ── Varios másteres ───────────────────────────────────────────────────────────
-- mesas.master_id es el máster principal (el dueño); los co-másteres son miembros con rol master.
create or replace function public.require_owner(p_mesa uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
begin
  if u is distinct from (select master_id from public.mesas where id = p_mesa) then perform public.fail('NOT_OWNER'); end if;
  return u;
end $$;

create or replace function public.set_member_master(p_mesa uuid, p_user uuid, p_master boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_owner(p_mesa);
begin
  if p_user = u then perform public.fail('INVALID_INPUT'); end if;
  update public.mesa_members set role = case when p_master then 'master' else 'player' end
   where mesa_id = p_mesa and user_id = p_user;
  if not found then perform public.fail('NOT_FOUND'); end if;
  perform public.emit_event(p_mesa, case when p_master then 'master_added' else 'master_removed' end, p_user,
    jsonb_build_object('nickname', (select nickname::text from public.profiles where id = p_user)));
end $$;

-- Ceder el rol de máster principal (decisión 3: quien cede queda como co-máster).
create or replace function public.transfer_mesa(p_mesa uuid, p_user uuid, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_owner(p_mesa);
begin
  if p_user = u then perform public.fail('INVALID_INPUT'); end if;
  if lower(trim(coalesce(p_confirm, ''))) <> lower(trim((select name from public.mesas where id = p_mesa))) then
    perform public.fail('CONFIRM_MISMATCH');
  end if;
  update public.mesa_members set role = 'master' where mesa_id = p_mesa and user_id = p_user;
  if not found then perform public.fail('NOT_FOUND'); end if;
  perform public.mark_via_rpc();
  update public.mesas set master_id = p_user where id = p_mesa;
  perform public.emit_event(p_mesa, 'mesa_transferred', p_user, jsonb_build_object('nickname', public.my_nick()));
end $$;

-- Expulsar: nadie expulsa al máster principal, y solo él expulsa a otros másteres.
create or replace function public.remove_member(p_mesa uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  nick text := (select nickname::text from public.profiles where id = p_user);
  dueno uuid := (select master_id from public.mesas where id = p_mesa);
begin
  if p_user = u then perform public.fail('CANNOT_REMOVE_SELF'); end if;
  if p_user = dueno then perform public.fail('NOT_OWNER'); end if;
  if u <> dueno and exists (select 1 from public.mesa_members where mesa_id = p_mesa and user_id = p_user and role = 'master') then
    perform public.fail('NOT_OWNER');
  end if;
  delete from public.mesa_members where mesa_id = p_mesa and user_id = p_user;
  if not found then perform public.fail('NOT_FOUND'); end if;
  perform public.mark_via_rpc();
  perform set_config('app.sistema', 'on', true);
  update public.characters set archived_at = now() where mesa_id = p_mesa and user_id = p_user and archived_at is null;
  perform set_config('app.sistema', '', true);
  perform public.emit_event(p_mesa, 'member_removed', null, jsonb_build_object('nickname', nick));
end $$;

create or replace function public.set_mesa_open(p_mesa uuid, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_master(p_mesa);
  perform public.mark_via_rpc();
  update public.mesas set closed_at = case when p_open then null else now() end where id = p_mesa;
  perform public.emit_event(p_mesa, case when p_open then 'mesa_opened' else 'mesa_closed' end, null, '{}'::jsonb);
end $$;

-- ── Reglas editables ──────────────────────────────────────────────────────────
alter table public.characters add column por_ajustar boolean not null default false;

create or replace function public.mesas_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.via_rpc() and (
    new.config is distinct from old.config or new.code is distinct from old.code
    or new.master_id is distinct from old.master_id or new.template_id is distinct from old.template_id
    or new.setup_completed_at is distinct from old.setup_completed_at
    or new.config_locked_at is distinct from old.config_locked_at
    or new.closed_at is distinct from old.closed_at
  ) then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  return new;
end $$;

create or replace function public.characters_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.via_rpc() or public.is_master(old.mesa_id) then
    return new;
  end if;
  if new.status is distinct from old.status or new.review_comment is distinct from old.review_comment
     or new.approved_at is distinct from old.approved_at or new.submitted_at is distinct from old.submitted_at
     or new.archived_at is distinct from old.archived_at or new.resource_overrides is distinct from old.resource_overrides
     or new.resource_spent is distinct from old.resource_spent or new.user_id is distinct from old.user_id
     or new.mesa_id is distinct from old.mesa_id or new.por_ajustar is distinct from old.por_ajustar then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  if (new.base_stats is distinct from old.base_stats or new.race_id is distinct from old.race_id)
     and old.status not in ('draft', 'changes_requested') then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  return new;
end $$;

-- Claves de estadística que usa una configuración (principales y secundarias).
create or replace function public.config_stat_keys(p_config jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select e ->> 'key' as k from jsonb_array_elements(p_config -> 'primaryStats') e
    union
    select s ->> 'key' from jsonb_each(coalesce(p_config -> 'secondaryStats' -> 'map', '{}'::jsonb)) m,
      jsonb_array_elements(m.value) s
     where coalesce((p_config -> 'secondaryStats' ->> 'enabled')::boolean, false)
  ) x
$$;

-- Consecuencias de cambiar las reglas sobre los personajes que ya existen (decisión 4): lo
-- equipado en ranuras que ya no existen vuelve al inventario, y quien deja de cumplir el reparto
-- conserva sus puntos y queda «por ajustar» para que el máster lo revise.
create or replace function public.aplicar_cambio_reglas(p_mesa uuid, p_viejo jsonb, p_nuevo jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ranuras text[];
  reparto_cambio boolean;
begin
  if p_viejo is null then return; end if;
  perform public.mark_via_rpc();
  perform set_config('app.sistema', 'on', true);
  select coalesce(array_agg(e ->> 'key'), '{}') into ranuras from jsonb_array_elements(p_nuevo -> 'equipmentSlots') e;
  update public.holdings set location = 'inventario', slot = null
   where mesa_id = p_mesa and location = 'equipado' and not (slot = any (ranuras));
  reparto_cambio := public.config_stat_keys(p_viejo) is distinct from public.config_stat_keys(p_nuevo)
    or p_viejo -> 'pointsTotal' is distinct from p_nuevo -> 'pointsTotal'
    or p_viejo -> 'creationRange' is distinct from p_nuevo -> 'creationRange'
    or p_viejo -> 'secondaryStats' is distinct from p_nuevo -> 'secondaryStats';
  if reparto_cambio then
    update public.characters set por_ajustar = true
     where mesa_id = p_mesa and archived_at is null and status <> 'draft'
       and not public.points_valid(p_nuevo, base_stats);
  end if;
  perform set_config('app.sistema', '', true);
end $$;
revoke execute on function public.aplicar_cambio_reglas(uuid, jsonb, jsonb) from public, anon, authenticated;

-- Guardar la configuración ya no se bloquea al aprobar el primer personaje.
create or replace function public.complete_setup(p_mesa uuid, p_config jsonb, p_template uuid default null, p_save_as text default null, p_base text default 'custom')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  plantilla uuid;
  viejo jsonb := (select config from public.mesas where id = p_mesa);
begin
  perform public.validate_config(p_config);
  perform public.mark_via_rpc();
  update public.mesas
     set config = p_config,
         template_id = coalesce(p_template, template_id),
         setup_completed_at = coalesce(setup_completed_at, now())
   where id = p_mesa;
  perform public.aplicar_cambio_reglas(p_mesa, viejo, p_config);
  if p_save_as is not null and char_length(trim(p_save_as)) > 0 then
    insert into public.templates (owner_id, name, base, config)
    values (u, trim(p_save_as), case when p_base in ('dnd5e', 'reminiscencia') then p_base else 'custom' end, p_config)
    returning id into plantilla;
  end if;
  return jsonb_build_object('template_id', plantilla);
end $$;

create or replace function public.mark_character_reviewed(p_character uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.characters;
begin
  select * into c from public.characters where id = p_character;
  if c.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(c.mesa_id);
  perform public.mark_via_rpc();
  update public.characters set por_ajustar = false where id = c.id;
end $$;

-- ── Revertir y editar desde el historial ──────────────────────────────────────
create or replace function app_meta.tabla_vigilada(p_tabla text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = p_tabla and g.tgname = 'registrar_historial'
  )
$$;

-- Columnas que cambiaron en un registro del historial (sin updated_at).
create or replace function public.historial_columnas(h public.historial) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select k from jsonb_object_keys(coalesce(h.despues, h.antes)) k
     where k <> 'updated_at' and (h.despues -> k) is distinct from (h.antes -> k)
  ) x
$$;

create or replace function public.revert_change(p_id uuid, p_forzar boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.historial;
  actual jsonb;
  cols text[];
  col text;
begin
  select * into h from public.historial where id = p_id for update;
  if h.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(h.mesa_id);
  if h.revertido_at is not null then perform public.fail('INVALID_STATE'); end if;
  if not app_meta.tabla_vigilada(h.tabla) then perform public.fail('INVALID_INPUT'); end if;
  execute format('select to_jsonb(t) from public.%I t where t.id = $1', h.tabla) into actual using h.fila_id;
  perform public.mark_via_rpc();
  if h.op = 'INSERT' then
    if actual is null then perform public.fail('HISTORIAL_CONFLICTO'); end if;
    if not p_forzar and (actual - 'updated_at') is distinct from (h.despues - 'updated_at') then perform public.fail('HISTORIAL_CONFLICTO'); end if;
    execute format('delete from public.%I where id = $1', h.tabla) using h.fila_id;
  elsif h.op = 'DELETE' then
    if actual is not null then perform public.fail('HISTORIAL_CONFLICTO'); end if;
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', h.tabla, h.tabla) using h.antes;
  else
    if actual is null then perform public.fail('HISTORIAL_CONFLICTO'); end if;
    cols := public.historial_columnas(h);
    if array_length(cols, 1) is null then perform public.fail('INVALID_STATE'); end if;
    if not p_forzar then
      foreach col in array cols loop
        if (actual -> col) is distinct from (h.despues -> col) then perform public.fail('HISTORIAL_CONFLICTO'); end if;
      end loop;
    end if;
    execute format(
      'update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1) r) where t.id = $2',
      h.tabla,
      (select string_agg(quote_ident(c), ', ') from unnest(cols) c),
      (select string_agg('r.' || quote_ident(c), ', ') from unnest(cols) c),
      h.tabla
    ) using h.antes, h.fila_id;
  end if;
  update public.historial set revertido_at = now(), revertido_por = auth.uid() where id = h.id;
end $$;

-- Corrige a mano los valores de un cambio: solo las columnas que ese cambio tocó.
create or replace function public.edit_change(p_id uuid, p_valores jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.historial;
  actual jsonb;
  cols text[];
  pedidas text[];
begin
  select * into h from public.historial where id = p_id;
  if h.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(h.mesa_id);
  if h.op <> 'UPDATE' or not app_meta.tabla_vigilada(h.tabla) or jsonb_typeof(p_valores) <> 'object' then
    perform public.fail('INVALID_INPUT');
  end if;
  cols := public.historial_columnas(h);
  select coalesce(array_agg(k), '{}') into pedidas from jsonb_object_keys(p_valores) k;
  if array_length(pedidas, 1) is null or not (pedidas <@ cols) then perform public.fail('INVALID_INPUT'); end if;
  execute format('select to_jsonb(t) from public.%I t where t.id = $1', h.tabla) into actual using h.fila_id;
  if actual is null then perform public.fail('HISTORIAL_CONFLICTO'); end if;
  perform public.mark_via_rpc();
  execute format(
    'update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1) r) where t.id = $2',
    h.tabla,
    (select string_agg(quote_ident(c), ', ') from unnest(pedidas) c),
    (select string_agg('r.' || quote_ident(c), ', ') from unnest(pedidas) c),
    h.tabla
  ) using actual || p_valores, h.fila_id;
end $$;
