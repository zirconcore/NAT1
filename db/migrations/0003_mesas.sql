-- Fase 2 · Mesas, miembros, invitaciones, plantillas y eventos (spec §4.2, §4.4 events, §5 y §7).

create or replace function public.try_uuid(p text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- ¿La llamada viene de una RPC? Los triggers de guarda lo respetan (spec §5).
create or replace function public.via_rpc() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.via_rpc', true), '') = 'on'
$$;

create or replace function public.mark_via_rpc() returns void
language sql set search_path = '' as $$
  select set_config('app.via_rpc', 'on', true)
$$;

-- ── Plantillas ────────────────────────────────────────────────────────────────
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  base text not null check (base in ('dnd5e', 'reminiscencia', 'custom')),
  config jsonb not null,
  config_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger templates_updated_at before update on public.templates
  for each row execute function public.set_updated_at();

-- ── Mesas ─────────────────────────────────────────────────────────────────────
create table public.mesas (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  code char(6) not null unique check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  master_id uuid not null references auth.users (id) on delete cascade,
  template_id uuid references public.templates (id) on delete set null,
  config jsonb,
  setup_completed_at timestamptz,
  config_locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger mesas_updated_at before update on public.mesas
  for each row execute function public.set_updated_at();

create table public.mesa_members (
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('master', 'player')),
  joined_at timestamptz not null default now(),
  primary key (mesa_id, user_id)
);
create index mesa_members_user on public.mesa_members (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  invited_user_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index invitations_una_pendiente on public.invitations (mesa_id, invited_user_id) where status = 'pending';
create trigger invitations_updated_at before update on public.invitations
  for each row execute function public.set_updated_at();

create table public.events (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  recipient_id uuid references auth.users (id) on delete cascade,
  kind text not null check (kind in (
    'grant', 'xp', 'approval', 'changes_requested', 'level_up', 'invitation', 'member_joined',
    'skill_ready', 'submitted', 'member_removed', 'mission'
  )),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index events_mesa on public.events (mesa_id, created_at desc);
create index events_sin_leer on public.events (recipient_id) where read_at is null;

-- ── Auxiliares de permisos (spec §7) ──────────────────────────────────────────
create or replace function public.is_member(p_mesa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mesa_members m where m.mesa_id = p_mesa and m.user_id = auth.uid())
$$;

create or replace function public.is_master(p_mesa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mesa_members m where m.mesa_id = p_mesa and m.user_id = auth.uid() and m.role = 'master'
  )
$$;

create or replace function public.shares_mesa(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mesa_members a join public.mesa_members b on a.mesa_id = b.mesa_id
     where a.user_id = auth.uid() and b.user_id = p_user
  )
$$;

create or replace function public.require_member(p_mesa uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
begin
  if not public.is_member(p_mesa) then perform public.fail('NOT_MEMBER'); end if;
  return u;
end $$;

create or replace function public.require_master(p_mesa uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
begin
  if not public.is_master(p_mesa) then perform public.fail('NOT_MASTER'); end if;
  return u;
end $$;

create or replace function public.emit_event(p_mesa uuid, p_kind text, p_recipient uuid, p_payload jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.events (mesa_id, actor_id, recipient_id, kind, payload)
  values (p_mesa, auth.uid(), p_recipient, p_kind, coalesce(p_payload, '{}'::jsonb))
$$;
revoke execute on function public.emit_event(uuid, text, uuid, jsonb) from public, anon, authenticated;

create or replace function public.mesa_master(p_mesa uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select master_id from public.mesas where id = p_mesa
$$;

create or replace function public.my_nick() returns text
language sql stable security definer set search_path = '' as $$
  select nickname::text from public.profiles where id = auth.uid()
$$;

-- ── Validación de la configuración (espejo mínimo del Zod del cliente, spec §4.2) ──
create or replace function public.validate_config(p jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare
  claves text[];
  k text;
begin
  begin
    -- Cada condición se evalúa con coalesce: un campo que falta (null) cuenta como inválido.
    if not coalesce(p ->> 'version' = '1', false) then raise exception 'version'; end if;
    if not coalesce(jsonb_typeof(p -> 'primaryStats') = 'array'
       and jsonb_array_length(p -> 'primaryStats') between 1 and 12, false) then raise exception 'primaryStats'; end if;
    if not coalesce((p ->> 'pointsTotal')::int > 0, false) then raise exception 'pointsTotal'; end if;
    if not coalesce((p -> 'levels' ->> 'min')::int <= (p -> 'levels' ->> 'max')::int, false) then raise exception 'levels'; end if;
    if not coalesce((p -> 'creationRange' ->> 'min')::int <= (p -> 'creationRange' ->> 'max')::int, false) then raise exception 'range'; end if;
    select array_agg(e ->> 'key') into claves from jsonb_array_elements(p -> 'primaryStats') e;
    if not coalesce(array_length(claves, 1) = (select count(distinct x) from unnest(claves) x) and array_position(claves, null) is null, false) then
      raise exception 'keys';
    end if;
    if jsonb_typeof(p -> 'secondaryStats' -> 'enabled') is distinct from 'boolean' then raise exception 'secondaryStats'; end if;
    if (p -> 'secondaryStats' ->> 'enabled')::boolean then
      foreach k in array claves loop
        if not coalesce(jsonb_array_length(p -> 'secondaryStats' -> 'map' -> k) = 2, false) then raise exception 'secondary'; end if;
      end loop;
    end if;
    if not coalesce(jsonb_array_length(p -> 'resources') >= 1 and jsonb_array_length(p -> 'tiers') >= 1
       and jsonb_array_length(p -> 'equipmentSlots') >= 1, false) then raise exception 'lists'; end if;
    if not coalesce(p -> 'xp' ->> 'mode' in ('linear', 'incremental'), false) then raise exception 'xp'; end if;
  exception when others then
    perform public.fail('CONFIG_INVALID');
  end;
end $$;

create or replace function public.config_valid(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  perform public.validate_config(p);
  return true;
exception when others then
  return false;
end $$;

-- ── Guarda de mesas: config, código y estado solo cambian por RPC ─────────────
create or replace function public.mesas_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.via_rpc() and (
    new.config is distinct from old.config or new.code is distinct from old.code
    or new.master_id is distinct from old.master_id or new.template_id is distinct from old.template_id
    or new.setup_completed_at is distinct from old.setup_completed_at
    or new.config_locked_at is distinct from old.config_locked_at
  ) then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  if old.config_locked_at is not null and new.config is distinct from old.config then
    perform public.fail('CONFIG_LOCKED');
  end if;
  return new;
end $$;
create trigger mesas_guard before update on public.mesas for each row execute function public.mesas_guard();

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table public.templates enable row level security;
alter table public.mesas enable row level security;
alter table public.mesa_members enable row level security;
alter table public.invitations enable row level security;
alter table public.events enable row level security;

create policy templates_select on public.templates for select to authenticated
  using ((owner_id is null or owner_id = auth.uid()));
create policy templates_insert on public.templates for insert to authenticated
  with check (owner_id = auth.uid() and public.config_valid(config));
create policy templates_update on public.templates for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.config_valid(config));
create policy templates_delete on public.templates for delete to authenticated
  using (owner_id = auth.uid());

create policy mesas_select on public.mesas for select to authenticated using (public.is_member(id));
create policy mesas_update on public.mesas for update to authenticated
  using (public.is_master(id)) with check (public.is_master(id));
create policy mesas_delete on public.mesas for delete to authenticated using (public.is_master(id));

create policy members_select on public.mesa_members for select to authenticated
  using (public.is_member(mesa_id));

create policy invitations_select on public.invitations for select to authenticated
  using ((public.is_master(mesa_id) or invited_user_id = auth.uid()));

create policy events_select on public.events for select to authenticated
  using ((recipient_id = auth.uid() or public.is_master(mesa_id)));

-- Perfiles de quienes comparten mesa: nick, nombre y avatar (spec §7).
create policy profiles_select_comesa on public.profiles for select to authenticated
  using (public.shares_mesa(id));

-- ── RPC ───────────────────────────────────────────────────────────────────────
create or replace function public.new_mesa_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alfabeto constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alfabeto, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(alfabeto)), 1);
    end loop;
    exit when not exists (select 1 from public.mesas where code = c);
  end loop;
  return c;
end $$;

create or replace function public.create_mesa(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
  nombre text := trim(coalesce(p_name, ''));
  m public.mesas;
begin
  if char_length(nombre) not between 1 and 60 then perform public.fail('INVALID_INPUT'); end if;
  insert into public.mesas (name, code, master_id) values (nombre, public.new_mesa_code(), u) returning * into m;
  insert into public.mesa_members (mesa_id, user_id, role) values (m.id, u, 'master');
  return jsonb_build_object('id', m.id, 'code', m.code);
end $$;

create or replace function public.regenerate_code(p_mesa uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c text := public.new_mesa_code();
begin
  perform public.require_master(p_mesa);
  perform public.mark_via_rpc();
  update public.mesas set code = c where id = p_mesa;
  return c;
end $$;

create or replace function public.join_mesa_by_code(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
  c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  m uuid;
begin
  select id into m from public.mesas where code = c;
  if m is null then perform public.fail('CODE_NOT_FOUND'); end if;
  if exists (select 1 from public.mesa_members where mesa_id = m and user_id = u) then perform public.fail('ALREADY_MEMBER'); end if;
  insert into public.mesa_members (mesa_id, user_id, role) values (m, u, 'player');
  update public.invitations set status = 'accepted' where mesa_id = m and invited_user_id = u and status = 'pending';
  perform public.emit_event(m, 'member_joined', public.mesa_master(m), jsonb_build_object('nickname', public.my_nick()));
  return m;
end $$;

create or replace function public.invite_player(p_mesa uuid, p_target text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  objetivo text := lower(trim(coalesce(p_target, '')));
  invitado uuid;
  inv uuid;
begin
  if (select count(*) from public.invitations where invited_by = u and created_at > now() - interval '1 hour') >= 20 then
    perform public.fail('RATE_LIMITED');
  end if;
  select id into invitado from public.profiles where lower(nickname::text) = objetivo;
  if invitado is null then
    select id into invitado from auth.users where lower(email) = objetivo;
  end if;
  if invitado is null then perform public.fail('USER_NOT_FOUND'); end if;
  if exists (select 1 from public.mesa_members where mesa_id = p_mesa and user_id = invitado) then perform public.fail('ALREADY_MEMBER'); end if;
  if exists (select 1 from public.invitations where mesa_id = p_mesa and invited_user_id = invitado and status = 'pending') then
    perform public.fail('INVITATION_PENDING');
  end if;
  insert into public.invitations (mesa_id, invited_user_id, invited_by) values (p_mesa, invitado, u) returning id into inv;
  perform public.emit_event(p_mesa, 'invitation', invitado,
    jsonb_build_object('invitation_id', inv, 'mesa_name', (select name from public.mesas where id = p_mesa), 'by', public.my_nick()));
  return inv;
end $$;

create or replace function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m uuid;
begin
  select mesa_id into m from public.invitations where id = p_invitation and status = 'pending';
  if m is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(m);
  update public.invitations set status = 'revoked' where id = p_invitation;
end $$;

create or replace function public.respond_invitation(p_invitation uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
  inv public.invitations;
begin
  select * into inv from public.invitations where id = p_invitation and invited_user_id = u and status = 'pending';
  if inv.id is null then perform public.fail('NOT_FOUND'); end if;
  if p_accept then
    insert into public.mesa_members (mesa_id, user_id, role) values (inv.mesa_id, u, 'player') on conflict do nothing;
    update public.invitations set status = 'accepted' where id = inv.id;
    perform public.emit_event(inv.mesa_id, 'member_joined', public.mesa_master(inv.mesa_id), jsonb_build_object('nickname', public.my_nick()));
  else
    update public.invitations set status = 'declined' where id = inv.id;
  end if;
  return inv.mesa_id;
end $$;

-- Invitaciones pendientes del usuario, con el nombre de la mesa (aún no es miembro y no puede leerla).
create or replace function public.my_invitations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'mesa_id', i.mesa_id, 'mesa_name', m.name, 'by', p.nickname::text, 'created_at', i.created_at
    ) order by i.created_at desc)
    from public.invitations i
    join public.mesas m on m.id = i.mesa_id
    left join public.profiles p on p.id = i.invited_by
    where i.invited_user_id = u and i.status = 'pending'
  ), '[]'::jsonb);
end $$;

-- Invitaciones pendientes de una mesa, con el nick del invitado (para el máster).
create or replace function public.mesa_invitations(p_mesa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_master(p_mesa);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', i.id, 'nickname', p.nickname::text, 'created_at', i.created_at) order by i.created_at desc)
    from public.invitations i left join public.profiles p on p.id = i.invited_user_id
    where i.mesa_id = p_mesa and i.status = 'pending'
  ), '[]'::jsonb);
end $$;

create or replace function public.remove_member(p_mesa uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
begin
  if p_user = u then perform public.fail('CANNOT_REMOVE_SELF'); end if;
  delete from public.mesa_members where mesa_id = p_mesa and user_id = p_user;
  if not found then perform public.fail('NOT_FOUND'); end if;
end $$;

-- Guarda la configuración (asistente). Sirve también para editarla mientras no esté bloqueada.
create or replace function public.complete_setup(p_mesa uuid, p_config jsonb, p_template uuid default null, p_save_as text default null, p_base text default 'custom')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  plantilla uuid;
begin
  perform public.validate_config(p_config);
  if (select config_locked_at from public.mesas where id = p_mesa) is not null then perform public.fail('CONFIG_LOCKED'); end if;
  perform public.mark_via_rpc();
  update public.mesas
     set config = p_config,
         template_id = coalesce(p_template, template_id),
         setup_completed_at = coalesce(setup_completed_at, now())
   where id = p_mesa;
  if p_save_as is not null and char_length(trim(p_save_as)) > 0 then
    insert into public.templates (owner_id, name, base, config)
    values (u, trim(p_save_as), case when p_base in ('dnd5e', 'reminiscencia') then p_base else 'custom' end, p_config)
    returning id into plantilla;
  end if;
  return jsonb_build_object('template_id', plantilla);
end $$;

create or replace function public.update_config(p_mesa uuid, p_config jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.complete_setup(p_mesa, p_config);
end $$;

create or replace function public.mark_events_read(p_mesa uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
begin
  update public.events set read_at = now()
   where recipient_id = u and read_at is null and (p_mesa is null or mesa_id = p_mesa);
end $$;

-- Avatares visibles para quienes comparten mesa.
create policy avatars_comesa_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.shares_mesa(public.try_uuid((storage.foldername(name))[1])));
