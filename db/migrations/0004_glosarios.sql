-- Fase 3 · Glosarios del máster, personajes, holdings, XP y misiones (spec §4.3, §4.4, §5 y §7).

-- ── Tablas ────────────────────────────────────────────────────────────────────
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  cost_amount integer,
  cost_resource text,
  cost_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.races (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  stats jsonb,
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  image_path text,
  tier text not null,
  description text not null default '',
  effects text not null default '',
  slot text,
  weight numeric(8, 2) not null default 0 check (weight >= 0),
  modifiers jsonb not null default '[]'::jsonb check (jsonb_typeof(modifiers) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.item_skills (
  item_id uuid not null references public.items (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  primary key (item_id, skill_id)
);

create table public.npcs (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  photo_path text,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  history text not null default '',
  race_id uuid references public.races (id) on delete set null,
  level integer not null default 1,
  stats jsonb not null default '{}'::jsonb,
  known_info text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.characters (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  race_id uuid references public.races (id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  nickname text,
  title text,
  age integer check (age is null or age between 0 and 100000),
  height numeric(4, 2),
  portrait_path text,
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'changes_requested', 'approved')),
  review_comment text,
  submitted_at timestamptz,
  approved_at timestamptz,
  base_stats jsonb not null default '{}'::jsonb,
  resource_overrides jsonb not null default '{}'::jsonb,
  resource_spent jsonb not null default '{}'::jsonb,
  buffs jsonb not null default '{}'::jsonb,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index characters_uno_activo on public.characters (mesa_id, user_id) where archived_at is null;

create table public.relationships (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  from_character_id uuid references public.characters (id) on delete cascade,
  from_npc_id uuid references public.npcs (id) on delete cascade,
  to_character_id uuid references public.characters (id) on delete cascade,
  to_npc_id uuid references public.npcs (id) on delete cascade,
  to_name text,
  target_label text not null default '',
  affinity text not null default 'neutral' check (affinity in ('amistad', 'neutral', 'enemistad')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(from_character_id, from_npc_id) = 1),
  check (num_nonnulls(to_character_id, to_npc_id, to_name) = 1)
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.missions (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  reward text not null default '',
  deadline text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.mission_assignments (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  status text not null default 'pendiente' check (status in ('pendiente', 'completada', 'incumplida')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mission_id, character_id)
);

create table public.xp_entries (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  amount integer not null,
  reason text not null default '',
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(character_id, npc_id) = 1)
);
create index xp_entries_character on public.xp_entries (character_id);

create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  item_id uuid references public.items (id) on delete cascade,
  custom_name text,
  custom_description text,
  custom_weight numeric(8, 2) check (custom_weight is null or custom_weight >= 0),
  quantity integer not null default 1 check (quantity > 0),
  location text not null default 'inventario' check (location in ('inventario', 'baul', 'equipado')),
  slot text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(character_id, npc_id) = 1),
  check (item_id is not null or char_length(coalesce(custom_name, '')) > 0),
  check (location <> 'equipado' or slot is not null)
);
create unique index holdings_ranura_libre on public.holdings (coalesce(character_id, npc_id), slot) where location = 'equipado';
create index holdings_character on public.holdings (character_id);

create table public.character_skills (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  dice_bonus integer not null default 0,
  enchantment text not null default '',
  twenties integer not null default 0 check (twenties >= 0),
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(character_id, npc_id) = 1)
);
create unique index character_skills_unica on public.character_skills (coalesce(character_id, npc_id), skill_id);

do $$
declare
  t text;
begin
  foreach t in array array['skills', 'races', 'items', 'npcs', 'characters', 'relationships', 'notes', 'missions',
    'mission_assignments', 'holdings', 'character_skills'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ── Auxiliares ────────────────────────────────────────────────────────────────
create or replace function public.owns_character(p_char uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.characters c where c.id = p_char and c.user_id = auth.uid() and c.archived_at is null)
$$;

create or replace function public.character_mesa(p_char uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select mesa_id from public.characters where id = p_char
$$;

create or replace function public.item_mesa(p_item uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select mesa_id from public.items where id = p_item
$$;

create or replace function public.mission_mesa(p_mission uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select mesa_id from public.missions where id = p_mission
$$;

-- El jugador ve una habilidad si la tiene o si se la da un ítem equipado (spec §7).
create or replace function public.can_see_skill(p_skill uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.character_skills cs join public.characters c on c.id = cs.character_id
     where cs.skill_id = p_skill and c.user_id = auth.uid() and c.archived_at is null
  ) or exists (
    select 1 from public.holdings h
      join public.item_skills x on x.item_id = h.item_id
      join public.characters c on c.id = h.character_id
     where x.skill_id = p_skill and h.location = 'equipado' and c.user_id = auth.uid() and c.archived_at is null
  )
$$;

create or replace function public.player_holds_item(p_item uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.holdings h join public.characters c on c.id = h.character_id
     where h.item_id = p_item and c.user_id = auth.uid() and c.archived_at is null
  )
$$;

create or replace function public.mission_assigned_to_me(p_mission uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mission_assignments a join public.characters c on c.id = a.character_id
     where a.mission_id = p_mission and c.user_id = auth.uid() and c.archived_at is null
  )
$$;

-- Nivel por XP total (spec §9.1), igual que nivelPorXp del motor de reglas.
create or replace function public.level_for_xp(p_config jsonb, p_xp integer) returns integer
language plpgsql immutable set search_path = '' as $$
declare
  minimo int := coalesce((p_config -> 'levels' ->> 'min')::int, 1);
  maximo int := coalesce((p_config -> 'levels' ->> 'max')::int, 1);
  n int := minimo;
  umbral int;
begin
  if p_config -> 'xp' ->> 'mode' = 'linear' then
    return least(maximo, minimo + floor(greatest(p_xp, 0)::numeric / greatest((p_config -> 'xp' ->> 'perLevel')::int, 1))::int);
  end if;
  for l in (minimo + 1)..maximo loop
    umbral := (p_config -> 'xp' -> 'thresholds' ->> l::text)::int;
    exit when umbral is null or umbral > p_xp;
    n := l;
  end loop;
  return n;
end $$;

create or replace function public.character_xp(p_char uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0)::int from public.xp_entries where character_id = p_char
$$;

-- La etiqueta del destino de un conocido se guarda al escribir: el jugador no puede leer los NPC.
create or replace function public.relationships_label() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.target_label := coalesce(
    new.to_name,
    (select name from public.npcs where id = new.to_npc_id),
    (select name from public.characters where id = new.to_character_id),
    ''
  );
  return new;
end $$;
create trigger relationships_label before insert or update on public.relationships
  for each row execute function public.relationships_label();

-- Guarda de holdings: el jugador solo crea y edita objetos sueltos; mover es por RPC (spec §7).
create or replace function public.holdings_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.via_rpc() or public.is_master(coalesce(new.mesa_id, old.mesa_id)) then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    if new.location = 'equipado' then perform public.fail('FORBIDDEN_FIELD'); end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.location is distinct from old.location or new.slot is distinct from old.slot
    or new.item_id is distinct from old.item_id or new.character_id is distinct from old.character_id
    or new.npc_id is distinct from old.npc_id or new.mesa_id is distinct from old.mesa_id
  ) then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  return coalesce(new, old);
end $$;
create trigger holdings_guard before insert or update on public.holdings
  for each row execute function public.holdings_guard();

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table public.skills enable row level security;
alter table public.races enable row level security;
alter table public.items enable row level security;
alter table public.item_skills enable row level security;
alter table public.npcs enable row level security;
alter table public.characters enable row level security;
alter table public.relationships enable row level security;
alter table public.notes enable row level security;
alter table public.missions enable row level security;
alter table public.mission_assignments enable row level security;
alter table public.xp_entries enable row level security;
alter table public.holdings enable row level security;
alter table public.character_skills enable row level security;

create policy skills_master on public.skills for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy skills_player_read on public.skills for select to authenticated
  using (public.can_see_skill(id));

create policy races_master on public.races for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy races_member_read on public.races for select to authenticated
  using (public.is_member(mesa_id));

create policy items_master on public.items for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy items_player_read on public.items for select to authenticated
  using (public.player_holds_item(id));

create policy item_skills_master on public.item_skills for all to authenticated
  using (public.is_master(public.item_mesa(item_id))) with check (public.is_master(public.item_mesa(item_id)));
create policy item_skills_player_read on public.item_skills for select to authenticated
  using (public.player_holds_item(item_id));

create policy npcs_master on public.npcs for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));

create policy characters_select on public.characters for select to authenticated
  using ((public.is_master(mesa_id) or (user_id = auth.uid() and archived_at is null)));
create policy characters_insert on public.characters for insert to authenticated
  with check (
    user_id = auth.uid() and public.is_member(mesa_id) and not public.is_master(mesa_id)
    and status = 'draft' and archived_at is null
    and exists (select 1 from public.mesas m where m.id = mesa_id and m.setup_completed_at is not null)
  );
create policy characters_update on public.characters for update to authenticated
  using ((public.is_master(mesa_id) or (user_id = auth.uid() and archived_at is null)))
  with check (public.is_master(mesa_id) or user_id = auth.uid());
create policy characters_delete on public.characters for delete to authenticated
  using ((public.is_master(mesa_id) or (user_id = auth.uid() and status = 'draft')));

create policy relationships_master on public.relationships for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy relationships_owner on public.relationships for all to authenticated
  using (from_character_id is not null and public.owns_character(from_character_id))
  with check (
    from_character_id is not null and public.owns_character(from_character_id)
    and mesa_id = public.character_mesa(from_character_id) and to_npc_id is null
  );

create policy notes_master on public.notes for all to authenticated
  using (public.is_master(mesa_id) and (character_id is not null or author_id = auth.uid()))
  with check (public.is_master(mesa_id) and (character_id is not null or author_id = auth.uid()));
create policy notes_owner on public.notes for all to authenticated
  using (character_id is not null and public.owns_character(character_id))
  with check (character_id is not null and public.owns_character(character_id) and author_id = auth.uid() and mesa_id = public.character_mesa(character_id));

create policy missions_master on public.missions for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy missions_player_read on public.missions for select to authenticated
  using (public.mission_assigned_to_me(id));

create policy assignments_master on public.mission_assignments for all to authenticated
  using (public.is_master(public.mission_mesa(mission_id))) with check (public.is_master(public.mission_mesa(mission_id)));
create policy assignments_player_read on public.mission_assignments for select to authenticated
  using (public.owns_character(character_id));

create policy xp_master_read on public.xp_entries for select to authenticated
  using (public.is_master(mesa_id));
create policy xp_player_read on public.xp_entries for select to authenticated
  using (character_id is not null and public.owns_character(character_id));

create policy holdings_master on public.holdings for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy holdings_owner_read on public.holdings for select to authenticated
  using (character_id is not null and public.owns_character(character_id));
create policy holdings_owner_loose_insert on public.holdings for insert to authenticated
  with check (item_id is null and character_id is not null and public.owns_character(character_id) and mesa_id = public.character_mesa(character_id));
create policy holdings_owner_loose_update on public.holdings for update to authenticated
  using (item_id is null and character_id is not null and public.owns_character(character_id))
  with check (item_id is null and public.owns_character(character_id));
create policy holdings_owner_loose_delete on public.holdings for delete to authenticated
  using (item_id is null and character_id is not null and public.owns_character(character_id));

create policy character_skills_master on public.character_skills for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy character_skills_owner_read on public.character_skills for select to authenticated
  using (character_id is not null and public.owns_character(character_id));

-- ── Storage: retratos e imágenes de la mesa (spec §4.5) ───────────────────────
create policy portraits_write on storage.objects for insert to authenticated
  with check (bucket_id = 'portraits' and (
    public.is_master(public.try_uuid((storage.foldername(name))[1]))
    or public.owns_character(public.try_uuid((storage.foldername(name))[2]))));
create policy portraits_update on storage.objects for update to authenticated
  using (bucket_id = 'portraits' and (
    public.is_master(public.try_uuid((storage.foldername(name))[1]))
    or public.owns_character(public.try_uuid((storage.foldername(name))[2]))));
create policy portraits_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portraits' and (
    public.is_master(public.try_uuid((storage.foldername(name))[1]))
    or public.owns_character(public.try_uuid((storage.foldername(name))[2]))));
create policy portraits_read on storage.objects for select to authenticated
  using (bucket_id = 'portraits' and public.is_member(public.try_uuid((storage.foldername(name))[1])));
create policy assets_write on storage.objects for insert to authenticated
  with check (bucket_id = 'mesa-assets' and public.is_master(public.try_uuid((storage.foldername(name))[1])));
create policy assets_update on storage.objects for update to authenticated
  using (bucket_id = 'mesa-assets' and public.is_master(public.try_uuid((storage.foldername(name))[1])));
create policy assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'mesa-assets' and public.is_master(public.try_uuid((storage.foldername(name))[1])));
create policy assets_read on storage.objects for select to authenticated
  using (bucket_id = 'mesa-assets' and (
    public.is_master(public.try_uuid((storage.foldername(name))[1]))
    or (public.is_member(public.try_uuid((storage.foldername(name))[1])) and (storage.foldername(name))[2] in ('items', 'races'))));

-- ── RPC ───────────────────────────────────────────────────────────────────────
-- Expulsar ahora también archiva el personaje (spec §5).
create or replace function public.remove_member(p_mesa uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  nick text := (select nickname::text from public.profiles where id = p_user);
begin
  if p_user = u then perform public.fail('CANNOT_REMOVE_SELF'); end if;
  delete from public.mesa_members where mesa_id = p_mesa and user_id = p_user;
  if not found then perform public.fail('NOT_FOUND'); end if;
  perform public.mark_via_rpc();
  update public.characters set archived_at = now() where mesa_id = p_mesa and user_id = p_user and archived_at is null;
  perform public.emit_event(p_mesa, 'member_removed', null, jsonb_build_object('nickname', nick));
end $$;

-- Lee un destinatario {character_id} o {npc_id} y valida que sea de la mesa.
create or replace function public.recipient_of(p_mesa uuid, p jsonb, out character_id uuid, out npc_id uuid, out user_id uuid, out nombre text)
language plpgsql stable security definer set search_path = '' as $$
begin
  character_id := public.try_uuid(p ->> 'character_id');
  npc_id := public.try_uuid(p ->> 'npc_id');
  if num_nonnulls(character_id, npc_id) <> 1 then perform public.fail('INVALID_INPUT'); end if;
  if character_id is not null then
    select c.user_id, c.name into user_id, nombre from public.characters c
     where c.id = character_id and c.mesa_id = p_mesa and c.archived_at is null;
    if user_id is null then perform public.fail('NOT_FOUND'); end if;
  else
    select n.name into nombre from public.npcs n where n.id = npc_id and n.mesa_id = p_mesa;
    if nombre is null then perform public.fail('NOT_FOUND'); end if;
  end if;
end $$;

-- Entrega atómica de ítems y habilidades a varios destinatarios (spec §5).
create or replace function public."grant"(p_mesa uuid, p_recipients jsonb, p_items jsonb default '[]'::jsonb, p_skills jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  r jsonb;
  d record;
  it jsonb;
  item uuid;
  qty int;
  sk text;
  resumen text;
  total int := 0;
begin
  if jsonb_typeof(p_recipients) <> 'array' or jsonb_array_length(p_recipients) = 0 then perform public.fail('INVALID_INPUT'); end if;
  if coalesce(jsonb_array_length(p_items), 0) + coalesce(jsonb_array_length(p_skills), 0) = 0 then perform public.fail('INVALID_INPUT'); end if;
  -- Valida todo antes de escribir.
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    item := public.try_uuid(it ->> 'item_id');
    qty := coalesce((it ->> 'qty')::int, 0);
    if qty <= 0 or not exists (select 1 from public.items where id = item and mesa_id = p_mesa) then perform public.fail('INVALID_INPUT'); end if;
  end loop;
  for sk in select * from jsonb_array_elements_text(coalesce(p_skills, '[]'::jsonb)) loop
    if not exists (select 1 from public.skills where id = public.try_uuid(sk) and mesa_id = p_mesa) then perform public.fail('INVALID_INPUT'); end if;
  end loop;
  select string_agg(x.txt, ', ') into resumen from (
    select i.name || ' ×' || (e ->> 'qty') as txt from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e join public.items i on i.id = public.try_uuid(e ->> 'item_id')
    union all
    select s.name from jsonb_array_elements_text(coalesce(p_skills, '[]'::jsonb)) k join public.skills s on s.id = public.try_uuid(k)
  ) x;

  perform public.mark_via_rpc();
  for r in select * from jsonb_array_elements(p_recipients) loop
    select * into d from public.recipient_of(p_mesa, r);
    for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
      item := public.try_uuid(it ->> 'item_id');
      qty := (it ->> 'qty')::int;
      update public.holdings h set quantity = h.quantity + qty
       where h.item_id = item and h.location = 'inventario'
         and h.character_id is not distinct from d.character_id and h.npc_id is not distinct from d.npc_id;
      if not found then
        insert into public.holdings (mesa_id, character_id, npc_id, item_id, quantity, location)
        values (p_mesa, d.character_id, d.npc_id, item, qty, 'inventario');
      end if;
    end loop;
    for sk in select * from jsonb_array_elements_text(coalesce(p_skills, '[]'::jsonb)) loop
      insert into public.character_skills (mesa_id, character_id, npc_id, skill_id, granted_by)
      values (p_mesa, d.character_id, d.npc_id, public.try_uuid(sk), u)
      on conflict do nothing;
    end loop;
    if d.user_id is not null then
      perform public.emit_event(p_mesa, 'grant', d.user_id, jsonb_build_object('character_id', d.character_id, 'character_name', d.nombre, 'summary', resumen));
    end if;
    total := total + 1;
  end loop;
  return jsonb_build_object('recipients', total, 'summary', resumen);
end $$;

create or replace function public.revoke_holding(p_holding uuid, p_qty integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.holdings;
begin
  select * into h from public.holdings where id = p_holding;
  if h.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(h.mesa_id);
  if p_qty <= 0 then perform public.fail('INVALID_INPUT'); end if;
  if p_qty > h.quantity then perform public.fail('NOT_ENOUGH'); end if;
  perform public.mark_via_rpc();
  if p_qty = h.quantity then
    delete from public.holdings where id = p_holding;
  else
    update public.holdings set quantity = quantity - p_qty where id = p_holding;
  end if;
end $$;

-- Da XP a varios personajes o NPC; avisa la subida de nivel (spec §5).
create or replace function public.award_xp(p_mesa uuid, p_targets jsonb, p_amount integer, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  cfg jsonb := (select config from public.mesas where id = p_mesa);
  r jsonb;
  d record;
  antes int;
  nivel_antes int;
  nivel_despues int;
  salida jsonb := '[]'::jsonb;
begin
  if cfg is null then perform public.fail('SETUP_PENDING'); end if;
  if p_amount is null or p_amount = 0 then perform public.fail('INVALID_INPUT'); end if;
  if jsonb_typeof(p_targets) <> 'array' or jsonb_array_length(p_targets) = 0 then perform public.fail('INVALID_INPUT'); end if;
  for r in select * from jsonb_array_elements(p_targets) loop
    select * into d from public.recipient_of(p_mesa, r);
    insert into public.xp_entries (mesa_id, character_id, npc_id, amount, reason, granted_by)
    values (p_mesa, d.character_id, d.npc_id, p_amount, coalesce(p_reason, ''), u);
    if d.character_id is not null then
      antes := public.character_xp(d.character_id) - p_amount;
      nivel_antes := public.level_for_xp(cfg, antes);
      nivel_despues := public.level_for_xp(cfg, antes + p_amount);
      perform public.emit_event(p_mesa, 'xp', d.user_id,
        jsonb_build_object('character_id', d.character_id, 'character_name', d.nombre, 'amount', p_amount, 'reason', p_reason));
      if nivel_despues > nivel_antes then
        perform public.emit_event(p_mesa, 'level_up', d.user_id,
          jsonb_build_object('character_id', d.character_id, 'character_name', d.nombre, 'level', nivel_despues));
      end if;
      salida := salida || jsonb_build_object('character_id', d.character_id, 'level', nivel_despues, 'level_up', nivel_despues > nivel_antes);
    end if;
  end loop;
  return salida;
end $$;

create or replace function public.assign_mission(p_mission uuid, p_characters jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.missions;
  c text;
  d record;
begin
  select * into m from public.missions where id = p_mission;
  if m.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(m.mesa_id);
  for c in select * from jsonb_array_elements_text(coalesce(p_characters, '[]'::jsonb)) loop
    select * into d from public.recipient_of(m.mesa_id, jsonb_build_object('character_id', c));
    insert into public.mission_assignments (mission_id, character_id) values (p_mission, d.character_id) on conflict do nothing;
    if found then
      perform public.emit_event(m.mesa_id, 'mission', d.user_id,
        jsonb_build_object('character_id', d.character_id, 'character_name', d.nombre, 'mission_name', m.name));
    end if;
  end loop;
end $$;

-- Lo que el grupo ve de cada personaje: nombre, título, retrato y nivel (spec §7, vista party).
create or replace function public.party(p_mesa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  cfg jsonb;
begin
  perform public.require_member(p_mesa);
  cfg := (select config from public.mesas where id = p_mesa);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'user_id', c.user_id, 'name', c.name, 'title', c.title, 'portrait_path', c.portrait_path,
      'status', c.status, 'level', case when cfg is null then 1 else public.level_for_xp(cfg, public.character_xp(c.id)) end
    ) order by c.created_at)
    from public.characters c where c.mesa_id = p_mesa and c.archived_at is null
  ), '[]'::jsonb);
end $$;
