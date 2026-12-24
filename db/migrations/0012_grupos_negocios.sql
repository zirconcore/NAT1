-- Fase 7 · Grupos y negocios (objetivos 28–29). Los grupos van primero porque un grupo puede
-- ser socio de un negocio.

-- Los jugadores ven también los logos de ranura (fase 3), íconos de grupo y logos de negocio.
drop policy assets_read on storage.objects;
create policy assets_read on storage.objects for select to authenticated
  using (bucket_id = 'mesa-assets' and (
    public.is_master(public.try_uuid((storage.foldername(name))[1]))
    or (public.is_member(public.try_uuid((storage.foldername(name))[1]))
        and (storage.foldername(name))[2] in ('items', 'races', 'slots', 'groups', 'businesses'))));

-- ── Grupos (objetivo 28) ──────────────────────────────────────────────────────
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  icon_path text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger groups_updated_at before update on public.groups for each row execute function public.set_updated_at();

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  role text not null default 'integrante' check (role in ('lider', 'colider', 'integrante')),
  status text not null default 'activo' check (status in ('activo', 'invitado', 'propuesto')),
  joined_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(character_id, npc_id) = 1)
);
create unique index group_members_uno on public.group_members (group_id, coalesce(character_id, npc_id));
create unique index group_members_un_lider on public.group_members (group_id) where role = 'lider' and status = 'activo';
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
-- Toda la mesa ve los grupos; los NPC de un grupo solo los ve el máster (los jugadores ven su nombre por la RPC).
create policy groups_select on public.groups for select to authenticated using (public.is_member(mesa_id));
create policy group_members_select on public.group_members for select to authenticated
  using (public.is_master(mesa_id) or (public.is_member(mesa_id) and character_id is not null));

-- Rol activo del usuario en un grupo (por su personaje), o null.
create or replace function public.my_group_role(p_group uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.group_members m join public.characters c on c.id = m.character_id
   where m.group_id = p_group and m.status = 'activo' and c.user_id = auth.uid() and c.archived_at is null
   limit 1
$$;

create or replace function app_meta.grupo_de(p_group uuid, p_lider boolean) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
begin
  select * into g from public.groups where id = p_group;
  if g.id is null then perform public.fail('NOT_FOUND'); end if;
  if public.mesa_cerrada(g.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  if p_lider and not (public.is_master(g.mesa_id) or coalesce(public.my_group_role(p_group), '') = 'lider') then
    perform public.fail('SOLO_LIDER');
  end if;
  return g;
end $$;

-- Sucesión: si no hay líder, lo toma el colíder más antiguo o, si no hay, el integrante más
-- antiguo (solo personajes). Si solo quedan NPC, el grupo queda en manos del máster.
create or replace function app_meta.sucesion_grupo(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  nuevo uuid;
begin
  if exists (select 1 from public.group_members where group_id = p_group and role = 'lider' and status = 'activo') then return; end if;
  select id into nuevo from public.group_members
   where group_id = p_group and status = 'activo' and character_id is not null
   order by case role when 'colider' then 0 else 1 end, joined_at limit 1;
  if nuevo is not null then update public.group_members set role = 'lider' where id = nuevo; end if;
end $$;

create or replace function public.create_group(p_mesa uuid, p_name text, p_description text default '', p_character uuid default null, p_npcs jsonb default '[]'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  g uuid;
  esm boolean := public.is_master(p_mesa);
begin
  perform public.require_member(p_mesa);
  if public.mesa_cerrada(p_mesa) then perform public.fail('MESA_CERRADA'); end if;
  if not esm then
    -- Un jugador crea grupos de jugadores o mixtos y queda como líder.
    if p_character is null or not exists (select 1 from public.characters where id = p_character and user_id = auth.uid() and mesa_id = p_mesa and status = 'approved' and archived_at is null) then
      perform public.fail('FORBIDDEN');
    end if;
    if jsonb_array_length(coalesce(p_npcs, '[]')) > 0 then perform public.fail('FORBIDDEN'); end if;
  elsif p_character is not null and not exists (select 1 from public.characters where id = p_character and mesa_id = p_mesa and archived_at is null) then
    perform public.fail('NOT_FOUND');
  end if;
  insert into public.groups (mesa_id, name, description, created_by) values (p_mesa, trim(p_name), coalesce(p_description, ''), auth.uid()) returning id into g;
  if p_character is not null then
    insert into public.group_members (group_id, mesa_id, character_id, role) values (g, p_mesa, p_character, 'lider');
  end if;
  insert into public.group_members (group_id, mesa_id, npc_id)
    select g, p_mesa, n.id from public.npcs n where n.mesa_id = p_mesa and n.id in (select public.try_uuid(x) from jsonb_array_elements_text(coalesce(p_npcs, '[]')) x);
  return g;
end $$;

create or replace function public.update_group(p_group uuid, p_name text, p_description text, p_icon_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := app_meta.grupo_de(p_group, true);
begin
  if p_icon_path is not null and p_icon_path !~ ('^' || g.mesa_id || '/groups/' || g.id || '(-[a-z0-9]+)?\.webp$') then perform public.fail('INVALID_INPUT'); end if;
  update public.groups set name = trim(p_name), description = coalesce(p_description, ''), icon_path = p_icon_path where id = g.id;
end $$;

create or replace function public.delete_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := app_meta.grupo_de(p_group, true);
begin
  delete from public.groups where id = g.id;
end $$;

create or replace function public.invite_to_group(p_group uuid, p_character uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := app_meta.grupo_de(p_group, true);
  u uuid;
begin
  select user_id into u from public.characters where id = p_character and mesa_id = g.mesa_id and status = 'approved' and archived_at is null;
  if u is null then perform public.fail('NOT_FOUND'); end if;
  if exists (select 1 from public.group_members where group_id = g.id and character_id = p_character) then perform public.fail('YA_ESTA'); end if;
  insert into public.group_members (group_id, mesa_id, character_id, status) values (g.id, g.mesa_id, p_character, 'invitado');
  perform public.emit_event(g.mesa_id, 'group_invite', u, jsonb_build_object('group_name', g.name, 'group_id', g.id));
end $$;

-- Nadie queda dentro sin su consentimiento: el invitado acepta o rechaza.
create or replace function public.respond_group_invite(p_member uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.group_members;
begin
  select * into m from public.group_members where id = p_member and status = 'invitado';
  if m.id is null then perform public.fail('NOT_FOUND'); end if;
  if not exists (select 1 from public.characters where id = m.character_id and user_id = auth.uid()) then perform public.fail('FORBIDDEN'); end if;
  if p_accept then
    update public.group_members set status = 'activo', joined_at = clock_timestamp() where id = m.id;
    perform app_meta.sucesion_grupo(m.group_id);
  else
    delete from public.group_members where id = m.id;
  end if;
end $$;

-- NPC que el personaje conoce (sus «Conocidos»): lo único que el líder puede proponer.
create or replace function public.known_npcs(p_character uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('id', n.id, 'name', n.name)), '[]'::jsonb)
    from public.relationships r join public.npcs n on n.id = r.to_npc_id
   where r.from_character_id = p_character
     and (public.is_master(n.mesa_id) or exists (select 1 from public.characters c where c.id = p_character and c.user_id = auth.uid()))
$$;

create or replace function public.propose_npc(p_group uuid, p_npc uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := app_meta.grupo_de(p_group, true);
begin
  if not exists (select 1 from public.npcs where id = p_npc and mesa_id = g.mesa_id) then perform public.fail('NOT_FOUND'); end if;
  if exists (select 1 from public.group_members where group_id = g.id and npc_id = p_npc) then perform public.fail('YA_ESTA'); end if;
  insert into public.group_members (group_id, mesa_id, npc_id, status) values (g.id, g.mesa_id, p_npc, case when public.is_master(g.mesa_id) then 'activo' else 'propuesto' end);
  if not public.is_master(g.mesa_id) then
    perform public.emit_event(g.mesa_id, 'npc_proposed', public.mesa_master(g.mesa_id),
      jsonb_build_object('group_name', g.name, 'npc_name', (select name from public.npcs where id = p_npc)));
  end if;
end $$;

-- Por los NPC decide el máster.
create or replace function public.resolve_npc_proposal(p_member uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.group_members;
begin
  select * into m from public.group_members where id = p_member and status = 'propuesto';
  if m.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(m.mesa_id);
  if p_accept then update public.group_members set status = 'activo', joined_at = clock_timestamp() where id = m.id;
  else delete from public.group_members where id = m.id;
  end if;
end $$;

-- El máster saca a varios de una vez (también NPC); el líder expulsa personajes.
create or replace function public.remove_group_members(p_group uuid, p_ids jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := app_meta.grupo_de(p_group, true);
begin
  if not public.is_master(g.mesa_id) and exists (
    select 1 from public.group_members where group_id = g.id and npc_id is not null
       and id in (select public.try_uuid(x) from jsonb_array_elements_text(coalesce(p_ids, '[]')) x)
  ) then perform public.fail('SOLO_MASTER_NPC'); end if;
  delete from public.group_members where group_id = g.id and id in (select public.try_uuid(x) from jsonb_array_elements_text(coalesce(p_ids, '[]')) x);
  perform app_meta.sucesion_grupo(g.id);
end $$;

create or replace function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := app_meta.grupo_de(p_group, false);
begin
  delete from public.group_members m using public.characters c
   where m.group_id = g.id and c.id = m.character_id and c.user_id = auth.uid();
  if not found then perform public.fail('NOT_FOUND'); end if;
  perform app_meta.sucesion_grupo(g.id);
end $$;

create or replace function public.set_group_role(p_member uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.group_members;
  g public.groups;
begin
  select * into m from public.group_members where id = p_member and status = 'activo';
  if m.id is null then perform public.fail('NOT_FOUND'); end if;
  g := app_meta.grupo_de(m.group_id, true);
  if p_role not in ('lider', 'colider', 'integrante') then perform public.fail('INVALID_INPUT'); end if;
  if p_role = 'lider' then
    if m.character_id is null then perform public.fail('INVALID_INPUT'); end if;
    update public.group_members set role = 'colider' where group_id = g.id and role = 'lider';
  end if;
  update public.group_members set role = p_role where id = m.id;
  perform app_meta.sucesion_grupo(g.id);
end $$;

-- El ícono lo sube el líder o el máster: mesa-assets/<mesa>/groups/<grupo>[-x].webp.
create or replace function public.can_upload_group_icon(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_name))[2] = 'groups' and exists (
    select 1 from public.groups g
     where g.id = public.try_uuid(substring(split_part(p_name, '/', 3) from '^([0-9a-f-]{36})'))
       and g.mesa_id::text = (storage.foldername(p_name))[1]
       and public.my_group_role(g.id) = 'lider')
$$;
create policy assets_group_icon_write on storage.objects for insert to authenticated
  with check (bucket_id = 'mesa-assets' and public.can_upload_group_icon(name));
create policy assets_group_icon_update on storage.objects for update to authenticated
  using (bucket_id = 'mesa-assets' and public.can_upload_group_icon(name));

-- ── Negocios (objetivo 29) ────────────────────────────────────────────────────
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null default 'otro' check (kind in ('tienda', 'taller', 'taberna', 'gremio', 'ruta', 'servicios', 'otro')),
  description text not null default '' check (char_length(description) <= 4000),
  logo_path text,
  status text not null default 'activo' check (status in ('propuesto', 'activo', 'pausado', 'cerrado')),
  commission_pct numeric(5, 2) not null default 0 check (commission_pct between 0 and 100),
  maintenance bigint not null default 0 check (maintenance >= 0),
  maintenance_period text not null default 'semana' check (maintenance_period in ('sesion', 'dia', 'semana', 'mes')),
  performance_roll boolean not null default false,
  proposed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger businesses_updated_at before update on public.businesses for each row execute function public.set_updated_at();

create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  role text not null default 'socio' check (role in ('dueno', 'socio', 'empleado', 'proveedor', 'cliente')),
  share_pct numeric(5, 2) not null default 0 check (share_pct between 0 and 100),
  check (num_nonnulls(character_id, npc_id, group_id) = 1)
);

-- Cobros: qué (dinero, ítems, servicio), cuánto (fijo, porcentaje o tirada), cada cuánto y
-- quién paga y quién recibe ('negocio' o un involucrado).
create table public.business_charges (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  amount_kind text not null default 'fijo' check (amount_kind in ('fijo', 'porcentaje', 'tirada')),
  amount bigint not null default 0 check (amount >= 0),
  pct numeric(5, 2) not null default 0 check (pct between 0 and 100),
  dice text,
  dice_unit bigint not null default 1 check (dice_unit >= 1),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  service text not null default '',
  frequency text not null default 'semana' check (frequency in ('transaccion', 'sesion', 'dia', 'semana', 'mes')),
  payer uuid references public.business_members (id) on delete cascade,
  receiver uuid references public.business_members (id) on delete cascade
);

create table public.business_periods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  days integer not null default 0 check (days between 0 and 365),
  roll integer,
  summary jsonb not null default '{}'::jsonb,
  closed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index business_periods_abierto on public.business_periods (business_id) where closed_at is null;

create table public.business_ledger (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  kind text not null default 'venta' check (kind in ('venta', 'cobro', 'ajuste', 'cierre')),
  amount bigint not null,
  commission bigint not null default 0,
  items jsonb not null default '[]'::jsonb,
  note text not null default '' check (char_length(note) <= 300),
  member_id uuid references public.business_members (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  period_id uuid references public.business_periods (id) on delete set null,
  created_at timestamptz not null default now()
);
create index business_ledger_abierto on public.business_ledger (business_id) where period_id is null;

-- ¿El usuario participa? Por su personaje, o por un grupo del que es integrante activo.
create or replace function public.business_involved(p_business uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members bm
      left join public.characters c on c.id = bm.character_id
      left join public.group_members gm on gm.group_id = bm.group_id and gm.status = 'activo'
      left join public.characters gc on gc.id = gm.character_id
     where bm.business_id = p_business and (c.user_id = auth.uid() or gc.user_id = auth.uid())
  ) or exists (select 1 from public.businesses b where b.id = p_business and b.proposed_by = auth.uid())
$$;

alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.business_charges enable row level security;
alter table public.business_periods enable row level security;
alter table public.business_ledger enable row level security;
create policy businesses_select on public.businesses for select to authenticated using (public.is_master(mesa_id) or public.business_involved(id));
create policy business_members_select on public.business_members for select to authenticated using (public.is_master(mesa_id) or public.business_involved(business_id));
create policy business_charges_select on public.business_charges for select to authenticated using (public.is_master(mesa_id) or public.business_involved(business_id));
create policy business_periods_select on public.business_periods for select to authenticated using (public.is_master(mesa_id) or public.business_involved(business_id));
create policy business_ledger_select on public.business_ledger for select to authenticated using (public.is_master(mesa_id) or public.business_involved(business_id));
select app_meta.vigilar_tabla('business_ledger');

-- Un jugador propone un negocio; queda como dueño al 100 % hasta que el máster lo apruebe.
create or replace function public.propose_business(p_character uuid, p_name text, p_kind text, p_description text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.characters;
  b uuid;
begin
  select * into c from public.characters where id = p_character and user_id = auth.uid() and status = 'approved' and archived_at is null;
  if c.id is null then perform public.fail('FORBIDDEN'); end if;
  insert into public.businesses (mesa_id, name, kind, description, status, proposed_by)
  values (c.mesa_id, trim(p_name), coalesce(p_kind, 'otro'), coalesce(p_description, ''), 'propuesto', auth.uid()) returning id into b;
  insert into public.business_members (business_id, mesa_id, character_id, role, share_pct) values (b, c.mesa_id, c.id, 'dueno', 100);
  perform public.emit_event(c.mesa_id, 'business_proposed', public.mesa_master(c.mesa_id), jsonb_build_object('character_name', c.name, 'business_name', trim(p_name)));
  return b;
end $$;

create or replace function public.approve_business(p_business uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.businesses;
begin
  select * into b from public.businesses where id = p_business and status = 'propuesto';
  if b.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(b.mesa_id);
  if p_accept then update public.businesses set status = 'activo' where id = b.id;
  else delete from public.businesses where id = b.id;
  end if;
  perform public.emit_event(b.mesa_id, case when p_accept then 'business_approved' else 'business_rejected' end, b.proposed_by, jsonb_build_object('business_name', b.name));
end $$;

-- Crear o editar un negocio con involucrados y cobros (solo el máster). Los porcentajes de
-- dueños y socios deben sumar 100.
create or replace function public.save_business(p_business uuid, p_data jsonb, p_members jsonb, p_charges jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  mesa uuid := coalesce((select mesa_id from public.businesses where id = p_business), public.try_uuid(p_data ->> 'mesa_id'));
  b uuid := p_business;
  m jsonb;
  ch jsonb;
  suma numeric;
  ids jsonb := '{}'::jsonb;
  nuevo uuid;
begin
  if mesa is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(mesa);
  select coalesce(sum((x ->> 'share_pct')::numeric), 0) into suma from jsonb_array_elements(coalesce(p_members, '[]')) x where x ->> 'role' in ('dueno', 'socio');
  if exists (select 1 from jsonb_array_elements(coalesce(p_members, '[]')) x where x ->> 'role' in ('dueno', 'socio')) and suma <> 100 then
    perform public.fail('PARTICIPACION_100');
  end if;
  if b is null then
    insert into public.businesses (mesa_id, name) values (mesa, coalesce(nullif(trim(p_data ->> 'name'), ''), 'Negocio')) returning id into b;
  end if;
  update public.businesses set
    name = coalesce(nullif(trim(p_data ->> 'name'), ''), name),
    kind = coalesce(p_data ->> 'kind', kind),
    description = coalesce(p_data ->> 'description', description),
    logo_path = case when p_data ? 'logo_path' then nullif(p_data ->> 'logo_path', '') else logo_path end,
    status = coalesce(p_data ->> 'status', status),
    commission_pct = coalesce((p_data ->> 'commission_pct')::numeric, commission_pct),
    maintenance = coalesce((p_data ->> 'maintenance')::bigint, maintenance),
    maintenance_period = coalesce(p_data ->> 'maintenance_period', maintenance_period),
    performance_roll = coalesce((p_data ->> 'performance_roll')::boolean, performance_roll)
   where id = b;
  -- Involucrados: se conservan los que traen id (los cobros los referencian).
  delete from public.business_members where business_id = b and id not in (
    select public.try_uuid(x ->> 'id') from jsonb_array_elements(coalesce(p_members, '[]')) x where x ? 'id');
  for m in select x from jsonb_array_elements(coalesce(p_members, '[]')) x loop
    if m ? 'id' and exists (select 1 from public.business_members where id = public.try_uuid(m ->> 'id') and business_id = b) then
      update public.business_members set role = m ->> 'role', share_pct = coalesce((m ->> 'share_pct')::numeric, 0) where id = (m ->> 'id')::uuid;
      ids := ids || jsonb_build_object(m ->> 'id', m ->> 'id');
    else
      insert into public.business_members (business_id, mesa_id, character_id, npc_id, group_id, role, share_pct)
      values (b, mesa,
        (select id from public.characters where id = public.try_uuid(m ->> 'character_id') and mesa_id = mesa),
        (select id from public.npcs where id = public.try_uuid(m ->> 'npc_id') and mesa_id = mesa),
        (select id from public.groups where id = public.try_uuid(m ->> 'group_id') and mesa_id = mesa),
        m ->> 'role', coalesce((m ->> 'share_pct')::numeric, 0))
      returning id into nuevo;
      -- La clave temporal (ref) permite que un cobro nuevo apunte a un involucrado nuevo.
      if m ? 'ref' then ids := ids || jsonb_build_object(m ->> 'ref', nuevo); end if;
    end if;
  end loop;
  delete from public.business_charges where business_id = b;
  for ch in select x from jsonb_array_elements(coalesce(p_charges, '[]')) x loop
    insert into public.business_charges (business_id, mesa_id, label, amount_kind, amount, pct, dice, dice_unit, items, service, frequency, payer, receiver)
    values (b, mesa, coalesce(nullif(trim(ch ->> 'label'), ''), 'Cobro'), coalesce(ch ->> 'amount_kind', 'fijo'),
      coalesce((ch ->> 'amount')::bigint, 0), coalesce((ch ->> 'pct')::numeric, 0), nullif(ch ->> 'dice', ''), coalesce((ch ->> 'dice_unit')::bigint, 1),
      coalesce(ch -> 'items', '[]'), coalesce(ch ->> 'service', ''), coalesce(ch ->> 'frequency', 'semana'),
      public.try_uuid(ids ->> (ch ->> 'payer')), public.try_uuid(ids ->> (ch ->> 'receiver')));
  end loop;
  return b;
end $$;

create or replace function public.delete_business(p_business uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mesa uuid := (select mesa_id from public.businesses where id = p_business);
begin
  if mesa is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(mesa);
  delete from public.businesses where id = p_business;
end $$;

-- Registrar una venta: la comisión del negocio se descuenta sola.
create or replace function public.record_sale(p_business uuid, p_amount bigint, p_note text default '', p_member uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.businesses;
  miembro uuid := p_member;
  fila uuid;
begin
  select * into b from public.businesses where id = p_business;
  if b.id is null then perform public.fail('NOT_FOUND'); end if;
  if not (public.is_master(b.mesa_id) or public.business_involved(b.id)) then perform public.fail('FORBIDDEN'); end if;
  if b.status <> 'activo' then perform public.fail('NEGOCIO_INACTIVO'); end if;
  if p_amount is null or p_amount <= 0 then perform public.fail('INVALID_INPUT'); end if;
  if miembro is null and not public.is_master(b.mesa_id) then
    select bm.id into miembro from public.business_members bm join public.characters c on c.id = bm.character_id
     where bm.business_id = b.id and c.user_id = auth.uid() limit 1;
  end if;
  if miembro is not null and not exists (select 1 from public.business_members where id = miembro and business_id = b.id) then perform public.fail('NOT_FOUND'); end if;
  insert into public.business_ledger (business_id, mesa_id, kind, amount, commission, note, member_id, actor_id)
  values (b.id, b.mesa_id, 'venta', p_amount, floor(p_amount * b.commission_pct / 100)::bigint, left(coalesce(p_note, ''), 300), miembro, auth.uid())
  returning id into fila;
  return fila;
end $$;

-- Unidades de una frecuencia dentro de un periodo de N días.
create or replace function app_meta.unidades(p_frecuencia text, p_dias int) returns int
language sql immutable set search_path = '' as $$
  select case p_frecuencia when 'dia' then greatest(p_dias, 0) when 'semana' then greatest(ceil(p_dias / 7.0)::int, 1)
              when 'mes' then greatest(ceil(p_dias / 30.0)::int, 1) else 1 end
$$;

-- Cálculo del cierre (objetivo 29). Rendimiento opcional al estilo de la Guía del Dungeon Master:
-- d100 + días trabajados; con poco el negocio paga más mantenimiento, con mucho lo cubre y gana
-- una tirada extra (en la denominación mayor de la mesa).
create or replace function app_meta.calcular_cierre(p_business uuid, p_days int, p_roll int, p_virtual boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.businesses := (select x from public.businesses x where x.id = p_business);
  cfg jsonb := (select config from public.mesas where id = b.mesa_id);
  mayor bigint := coalesce((select max((m ->> 'value')::bigint) from jsonb_array_elements(cfg -> 'currency') m), 1);
  ventas bigint;
  n_ventas int;
  comision bigint;
  vendedores jsonb;
  mantenimiento bigint;
  factor numeric := 1;
  total_tirada int;
  extra bigint := 0;
  extra_dados text;
  cobros jsonb := '[]'::jsonb;
  ch public.business_charges;
  monto bigint;
  ingresos bigint;
  neto bigint;
  reparto jsonb := '[]'::jsonb;
  dueno record;
begin
  select coalesce(sum(amount), 0), count(*), coalesce(sum(commission), 0) into ventas, n_ventas, comision
    from public.business_ledger where business_id = b.id and period_id is null and kind = 'venta';
  -- A cada vendedor le toca su venta menos la comisión.
  select coalesce(jsonb_agg(jsonb_build_object('member_id', member_id, 'amount', s)), '[]'::jsonb) into vendedores from (
    select member_id, sum(amount - commission) as s from public.business_ledger
     where business_id = b.id and period_id is null and kind = 'venta' and member_id is not null group by member_id
  ) x;
  mantenimiento := b.maintenance * app_meta.unidades(b.maintenance_period, p_days);
  if b.performance_roll then
    if coalesce(p_virtual, false) then p_roll := app_meta.tirar(100); end if;
    if p_roll is null or p_roll < 1 or p_roll > 100 then perform public.fail('TIRADA_FUERA_DE_RANGO'); end if;
    total_tirada := p_roll + p_days;
    factor := case when total_tirada <= 20 then 1.5 when total_tirada <= 30 then 1 when total_tirada <= 40 then 0.5 else 0 end;
    extra_dados := case when total_tirada >= 91 then '3d10' when total_tirada >= 81 then '2d8' when total_tirada >= 61 then '1d6' end;
    if extra_dados is not null then extra := (app_meta.tirar_expresion(extra_dados) ->> 'total')::bigint * 5 * mayor; end if;
  end if;
  mantenimiento := round(mantenimiento * factor);
  for ch in select * from public.business_charges where business_id = b.id loop
    monto := case ch.amount_kind
      when 'fijo' then ch.amount * case when ch.frequency = 'transaccion' then n_ventas else app_meta.unidades(ch.frequency, p_days) end
      when 'porcentaje' then floor(ventas * ch.pct / 100)
      else coalesce((app_meta.tirar_expresion(coalesce(ch.dice, '1d6')) ->> 'total')::bigint, 0) * ch.dice_unit
           * case when ch.frequency = 'transaccion' then n_ventas else app_meta.unidades(ch.frequency, p_days) end
    end;
    cobros := cobros || jsonb_build_array(jsonb_build_object('label', ch.label, 'amount', monto, 'payer', ch.payer, 'receiver', ch.receiver,
      'items', ch.items, 'service', ch.service));
  end loop;
  -- Ingresos del negocio: comisiones + cobros que recibe − cobros que paga.
  ingresos := comision
    + coalesce((select sum((c ->> 'amount')::bigint) from jsonb_array_elements(cobros) c where c ->> 'receiver' is null and c ->> 'payer' is not null), 0)
    - coalesce((select sum((c ->> 'amount')::bigint) from jsonb_array_elements(cobros) c where c ->> 'payer' is null and c ->> 'receiver' is not null), 0);
  neto := ingresos - mantenimiento + extra;
  for dueno in select id, share_pct from public.business_members where business_id = b.id and role in ('dueno', 'socio') and share_pct > 0 order by share_pct desc, id loop
    reparto := reparto || jsonb_build_array(jsonb_build_object('member_id', dueno.id, 'share_pct', dueno.share_pct, 'amount', floor(neto * dueno.share_pct / 100)::bigint));
  end loop;
  return jsonb_build_object('days', p_days, 'roll', p_roll, 'roll_total', total_tirada, 'sales', ventas, 'sales_count', n_ventas, 'commission', comision,
    'sellers', vendedores, 'maintenance', mantenimiento, 'maintenance_factor', factor, 'extra', extra, 'extra_dice', extra_dados,
    'charges', cobros, 'income', ingresos, 'net', neto, 'split', reparto);
end $$;

create or replace function public.preview_close_period(p_business uuid, p_days integer, p_roll integer default null, p_virtual boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.businesses;
  r jsonb;
begin
  select * into b from public.businesses where id = p_business;
  if b.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(b.mesa_id);
  if p_days is null or p_days < 0 or p_days > 365 then perform public.fail('INVALID_INPUT'); end if;
  r := app_meta.calcular_cierre(b.id, p_days, p_roll, p_virtual);
  delete from public.business_periods where business_id = b.id and closed_at is null;
  insert into public.business_periods (business_id, mesa_id, days, roll, summary, created_by) values (b.id, b.mesa_id, p_days, (r ->> 'roll')::int, r, auth.uid())
  returning jsonb_build_object('period_id', id) || r into r;
  return r;
end $$;

-- Mueve dinero a un involucrado: personaje, NPC o grupo (a partes iguales entre sus personajes).
-- Un monto negativo resta sin dejar a nadie en negativo.
create or replace function app_meta.pagar_a(p_member uuid, p_monto bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.business_members := (select x from public.business_members x where x.id = p_member);
  n int;
begin
  if m.id is null or p_monto = 0 then return; end if;
  perform public.mark_via_rpc();
  if m.character_id is not null then
    update public.characters set money = greatest(0, money + p_monto) where id = m.character_id;
  elsif m.npc_id is not null then
    update public.npcs set money = greatest(0, money + p_monto) where id = m.npc_id;
  else
    select count(*) into n from public.group_members where group_id = m.group_id and status = 'activo' and character_id is not null;
    if n > 0 then
      update public.characters c set money = greatest(0, c.money + (p_monto / n))
        from public.group_members gm where gm.group_id = m.group_id and gm.status = 'activo' and gm.character_id = c.id;
    end if;
  end if;
end $$;

create or replace function public.close_period(p_period uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.business_periods;
  b public.businesses;
  s jsonb;
  x jsonb;
  it jsonb;
  receptor public.business_members;
begin
  select * into p from public.business_periods where id = p_period and closed_at is null for update;
  if p.id is null then perform public.fail('NOT_FOUND'); end if;
  select * into b from public.businesses where id = p.business_id;
  perform public.require_master(b.mesa_id);
  if public.mesa_cerrada(b.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  s := p.summary;
  -- Si alguien registró ventas después de la vista previa, el cálculo ya no vale.
  if (select count(*) from public.business_ledger where business_id = b.id and period_id is null and kind = 'venta') <> (s ->> 'sales_count')::int then
    perform public.fail('CIERRE_DESACTUALIZADO');
  end if;
  for x in select v from jsonb_array_elements(s -> 'sellers') v loop
    perform app_meta.pagar_a((x ->> 'member_id')::uuid, (x ->> 'amount')::bigint);
  end loop;
  for x in select v from jsonb_array_elements(s -> 'charges') v loop
    if x ->> 'payer' is not null then perform app_meta.pagar_a((x ->> 'payer')::uuid, -(x ->> 'amount')::bigint); end if;
    if x ->> 'receiver' is not null then
      perform app_meta.pagar_a((x ->> 'receiver')::uuid, (x ->> 'amount')::bigint);
      -- Los ítems del cobro llegan al inventario de quien recibe (si es un personaje o NPC).
      select * into receptor from public.business_members where id = (x ->> 'receiver')::uuid;
      if receptor.character_id is not null or receptor.npc_id is not null then
        for it in select v from jsonb_array_elements(coalesce(x -> 'items', '[]')) v loop
          if exists (select 1 from public.items where id = public.try_uuid(it ->> 'item_id') and mesa_id = b.mesa_id) and coalesce((it ->> 'qty')::int, 0) > 0 then
            insert into public.holdings (mesa_id, character_id, npc_id, item_id, quantity)
            values (b.mesa_id, receptor.character_id, receptor.npc_id, (it ->> 'item_id')::uuid, (it ->> 'qty')::int);
          end if;
        end loop;
      end if;
    end if;
  end loop;
  for x in select v from jsonb_array_elements(s -> 'split') v loop
    perform app_meta.pagar_a((x ->> 'member_id')::uuid, (x ->> 'amount')::bigint);
  end loop;
  update public.business_ledger set period_id = p.id where business_id = b.id and period_id is null;
  insert into public.business_ledger (business_id, mesa_id, kind, amount, note, actor_id, period_id)
  values (b.id, b.mesa_id, 'cierre', (s ->> 'net')::bigint, 'Cierre de periodo (' || p.days || ' días)', auth.uid(), p.id);
  update public.business_periods set closed_at = now() where id = p.id;
  perform public.emit_event(b.mesa_id, 'business_closed', null, jsonb_build_object('business_name', b.name, 'net', s -> 'net'));
  return s;
end $$;

-- ── Las ventas del módulo viejo pasan a un negocio por personaje, sin perder nada ─
do $$
declare
  c record;
  b uuid;
  m uuid;
  p uuid;
  pct numeric;
begin
  perform set_config('app.sistema', 'on', true);
  for c in select distinct e.character_id, ch.name, ch.mesa_id from public.business_entries e join public.characters ch on ch.id = e.character_id loop
    pct := coalesce((select (config -> 'modules' -> 'business' ->> 'feePercent')::numeric from public.mesas where id = c.mesa_id), 0);
    insert into public.businesses (mesa_id, name, kind, commission_pct, status) values (c.mesa_id, 'Negocio de ' || left(c.name, 60), 'otro', pct, 'activo') returning id into b;
    insert into public.business_members (business_id, mesa_id, character_id, role, share_pct) values (b, c.mesa_id, c.character_id, 'dueno', 100) returning id into m;
    -- Las ventas ya se cobraron con el módulo viejo: quedan en un periodo cerrado.
    insert into public.business_periods (business_id, mesa_id, summary, closed_at) values (b, c.mesa_id, '{"migrado": true}', now()) returning id into p;
    insert into public.business_ledger (business_id, mesa_id, kind, amount, commission, note, member_id, period_id, created_at)
      select b, c.mesa_id, 'venta', e.amount, floor(e.amount * pct / 100)::bigint, e.note, m, p, e.created_at
        from public.business_entries e where e.character_id = c.character_id;
  end loop;
end $$;
