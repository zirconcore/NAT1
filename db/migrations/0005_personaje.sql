-- Fase 4 · Personaje: secundarias, debilidades, negocio, guarda, aprobación y acciones del día a día
-- (spec §4.4, §5, §7 y §9.3).

create table public.secondary_skills (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  key text,
  name text not null check (char_length(name) between 1 and 80),
  stat_key text,
  proficient boolean not null default false,
  extra_bonus integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(character_id, npc_id) = 1)
);
create trigger secondary_skills_updated_at before update on public.secondary_skills
  for each row execute function public.set_updated_at();

create table public.weaknesses (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 300),
  created_at timestamptz not null default now()
);

create table public.business_entries (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  amount integer not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

-- El jugador edita secundarias y debilidades solo en borrador o con cambios pedidos.
create or replace function public.character_editable(p_char uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.characters c
     where c.id = p_char and c.user_id = auth.uid() and c.archived_at is null and c.status in ('draft', 'changes_requested')
  )
$$;

alter table public.secondary_skills enable row level security;
alter table public.weaknesses enable row level security;
alter table public.business_entries enable row level security;

create policy secondary_master on public.secondary_skills for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy secondary_owner_read on public.secondary_skills for select to authenticated
  using (character_id is not null and public.owns_character(character_id));
create policy secondary_owner_write on public.secondary_skills for insert to authenticated
  with check (public.character_editable(character_id) and mesa_id = public.character_mesa(character_id));
create policy secondary_owner_update on public.secondary_skills for update to authenticated
  using (public.character_editable(character_id)) with check (public.character_editable(character_id));
create policy secondary_owner_delete on public.secondary_skills for delete to authenticated
  using (public.character_editable(character_id));

create policy weaknesses_master on public.weaknesses for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy weaknesses_owner_read on public.weaknesses for select to authenticated
  using (public.owns_character(character_id));
create policy weaknesses_owner_write on public.weaknesses for insert to authenticated
  with check (public.character_editable(character_id) and mesa_id = public.character_mesa(character_id));
create policy weaknesses_owner_delete on public.weaknesses for delete to authenticated
  using (public.character_editable(character_id));

create policy business_master on public.business_entries for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy business_owner on public.business_entries for all to authenticated
  using (public.owns_character(character_id))
  with check (public.owns_character(character_id) and mesa_id = public.character_mesa(character_id));

-- ── Guarda de personajes (spec §5) ────────────────────────────────────────────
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
     or new.mesa_id is distinct from old.mesa_id then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  if (new.base_stats is distinct from old.base_stats or new.race_id is distinct from old.race_id)
     and old.status not in ('draft', 'changes_requested') then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  return new;
end $$;
create trigger characters_guard before update on public.characters
  for each row execute function public.characters_guard();

-- ── Validación del reparto (spec §9.3, la misma que validarPuntos del cliente) ─
create or replace function public.points_valid(p_config jsonb, p_base jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  p jsonb;
  v int;
  a int;
  b int;
  total int := 0;
  minimo int := (p_config -> 'creationRange' ->> 'min')::int;
  maximo int := (p_config -> 'creationRange' ->> 'max')::int;
  secundarias boolean := coalesce((p_config -> 'secondaryStats' ->> 'enabled')::boolean, false);
  par jsonb;
begin
  for p in select * from jsonb_array_elements(p_config -> 'primaryStats') loop
    v := (p_base ->> (p ->> 'key'))::int;
    if v is null or v < minimo or v > maximo then return false; end if;
    total := total + v;
    if secundarias then
      par := p_config -> 'secondaryStats' -> 'map' -> (p ->> 'key');
      a := (p_base ->> (par -> 0 ->> 'key'))::int;
      b := (p_base ->> (par -> 1 ->> 'key'))::int;
      if a is null or b is null or a < 1 or b < 1 or a + b <> 2 * v then return false; end if;
    end if;
  end loop;
  return total = (p_config ->> 'pointsTotal')::int;
exception when others then
  return false;
end $$;

-- ── RPC del personaje ─────────────────────────────────────────────────────────
create or replace function public.submit_character(p_character uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
  c public.characters;
begin
  select * into c from public.characters where id = p_character and user_id = u and archived_at is null;
  if c.id is null then perform public.fail('NOT_FOUND'); end if;
  if c.status not in ('draft', 'changes_requested') then perform public.fail('INVALID_STATE'); end if;
  if not public.points_valid((select config from public.mesas where id = c.mesa_id), c.base_stats) then
    perform public.fail('POINTS_INVALID');
  end if;
  perform public.mark_via_rpc();
  update public.characters set status = 'pending_review', submitted_at = now() where id = c.id;
  perform public.emit_event(c.mesa_id, 'submitted', public.mesa_master(c.mesa_id), jsonb_build_object('character_id', c.id, 'character_name', c.name));
end $$;

create or replace function public.withdraw_character(p_character uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
begin
  perform public.mark_via_rpc();
  update public.characters set status = 'draft', submitted_at = null
   where id = p_character and user_id = u and status = 'pending_review' and archived_at is null;
  if not found then perform public.fail('INVALID_STATE'); end if;
end $$;

create or replace function public.review_character(p_character uuid, p_approve boolean, p_comment text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.characters;
begin
  select * into c from public.characters where id = p_character and archived_at is null;
  if c.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(c.mesa_id);
  if c.status <> 'pending_review' then perform public.fail('INVALID_STATE'); end if;
  perform public.mark_via_rpc();
  if p_approve then
    update public.characters set status = 'approved', approved_at = now(), review_comment = null where id = c.id;
    update public.mesas set config_locked_at = coalesce(config_locked_at, now()) where id = c.mesa_id;
    perform public.emit_event(c.mesa_id, 'approval', c.user_id, jsonb_build_object('character_id', c.id, 'character_name', c.name));
  else
    if char_length(trim(coalesce(p_comment, ''))) = 0 then perform public.fail('INVALID_INPUT'); end if;
    update public.characters set status = 'changes_requested', review_comment = trim(p_comment) where id = c.id;
    perform public.emit_event(c.mesa_id, 'changes_requested', c.user_id,
      jsonb_build_object('character_id', c.id, 'character_name', c.name, 'comment', trim(p_comment)));
  end if;
end $$;

-- ¿Puede el usuario actuar sobre el día a día de este personaje? (dueño aprobado o máster)
create or replace function public.can_play(p_char uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.characters c
     where c.id = p_char and c.archived_at is null
       and (public.is_master(c.mesa_id) or (c.user_id = auth.uid() and c.status = 'approved'))
  )
$$;

-- Suma atómica al gasto de un recurso; el gasto no baja de 0 (spec §5).
create or replace function public.adjust_resource(p_character uuid, p_key text, p_delta integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  c public.characters;
  nuevo int;
begin
  perform public.require_user();
  if not public.can_play(p_character) then perform public.fail('FORBIDDEN'); end if;
  select * into c from public.characters where id = p_character for update;
  if not exists (select 1 from jsonb_array_elements((select config from public.mesas where id = c.mesa_id) -> 'resources') r where r ->> 'key' = p_key) then
    perform public.fail('INVALID_INPUT');
  end if;
  nuevo := greatest(0, coalesce((c.resource_spent ->> p_key)::int, 0) + coalesce(p_delta, 0));
  perform public.mark_via_rpc();
  update public.characters set resource_spent = resource_spent || jsonb_build_object(p_key, nuevo) where id = c.id;
  return nuevo;
end $$;

create or replace function public.add_twenty(p_character_skill uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cs public.character_skills;
  c public.characters;
  cfg jsonb;
  necesarios int;
  nuevo int;
begin
  perform public.require_user();
  select * into cs from public.character_skills where id = p_character_skill for update;
  if cs.id is null or cs.character_id is null then perform public.fail('NOT_FOUND'); end if;
  if not public.can_play(cs.character_id) then perform public.fail('FORBIDDEN'); end if;
  select * into c from public.characters where id = cs.character_id;
  update public.character_skills set twenties = twenties + 1 where id = cs.id returning twenties into nuevo;
  cfg := (select config from public.mesas where id = c.mesa_id);
  if coalesce((cfg -> 'modules' -> 'skillImprovement' ->> 'enabled')::boolean, false) then
    necesarios := (cfg -> 'modules' -> 'skillImprovement' ->> 'twentiesNeeded')::int;
    if nuevo = necesarios then
      perform public.emit_event(c.mesa_id, 'skill_ready', public.mesa_master(c.mesa_id), jsonb_build_object(
        'character_id', c.id, 'character_name', c.name, 'character_skill_id', cs.id,
        'skill_name', (select name from public.skills where id = cs.skill_id)));
    end if;
  end if;
  return nuevo;
end $$;

create or replace function public.improve_skill(p_character_skill uuid, p_dice_bonus integer, p_description text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cs public.character_skills;
begin
  select * into cs from public.character_skills where id = p_character_skill;
  if cs.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(cs.mesa_id);
  update public.character_skills
     set dice_bonus = coalesce(p_dice_bonus, dice_bonus),
         enchantment = coalesce(nullif(trim(coalesce(p_description, '')), ''), enchantment),
         twenties = 0
   where id = cs.id;
end $$;

-- Mueve un holding entre inventario, baúl y equipado (spec §5). Al equipar valida la ranura
-- e intercambia con lo que hubiera; al guardar junta los montones del mismo ítem.
create or replace function public.move_holding(p_holding uuid, p_location text, p_slot text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.holdings;
  cfg jsonb;
  ranura_item text;
  ranura text := p_slot;
  ocupante uuid;
  destino uuid;
begin
  perform public.require_user();
  select * into h from public.holdings where id = p_holding for update;
  if h.id is null then perform public.fail('NOT_FOUND'); end if;
  if not (public.is_master(h.mesa_id) or (h.character_id is not null and public.can_play(h.character_id))) then
    perform public.fail('FORBIDDEN');
  end if;
  if p_location not in ('inventario', 'baul', 'equipado') then perform public.fail('INVALID_INPUT'); end if;
  cfg := (select config from public.mesas where id = h.mesa_id);
  if p_location = 'baul' and not coalesce((cfg -> 'modules' ->> 'chest')::boolean, false) then perform public.fail('CHEST_DISABLED'); end if;
  perform public.mark_via_rpc();

  if p_location = 'equipado' then
    if h.item_id is null then perform public.fail('NOT_EQUIPPABLE'); end if;
    select slot into ranura_item from public.items where id = h.item_id;
    if ranura_item is null then perform public.fail('NOT_EQUIPPABLE'); end if;
    ranura := coalesce(ranura, ranura_item);
    if ranura <> ranura_item then perform public.fail('SLOT_MISMATCH'); end if;
    if h.location = 'equipado' and h.slot = ranura then return; end if;
    select id into ocupante from public.holdings
     where location = 'equipado' and slot = ranura
       and character_id is not distinct from h.character_id and npc_id is not distinct from h.npc_id;
    if ocupante is not null then perform public.move_holding(ocupante, 'inventario'); end if;
    if h.quantity > 1 then
      update public.holdings set quantity = quantity - 1 where id = h.id;
      insert into public.holdings (mesa_id, character_id, npc_id, item_id, quantity, location, slot)
      values (h.mesa_id, h.character_id, h.npc_id, h.item_id, 1, 'equipado', ranura);
    else
      update public.holdings set location = 'equipado', slot = ranura where id = h.id;
    end if;
    return;
  end if;

  if h.item_id is not null then
    select id into destino from public.holdings
     where item_id = h.item_id and location = p_location and id <> h.id
       and character_id is not distinct from h.character_id and npc_id is not distinct from h.npc_id;
    if destino is not null then
      update public.holdings set quantity = quantity + h.quantity where id = destino;
      delete from public.holdings where id = h.id;
      return;
    end if;
  end if;
  update public.holdings set location = p_location, slot = null where id = h.id;
end $$;

