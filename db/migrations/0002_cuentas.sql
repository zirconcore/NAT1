-- Fase 1 · Cuentas (spec §4.1, §6 y §7). Corre igual en Postgres (Railway) y en PGlite.

-- Lanza un error de negocio con una clave que el cliente traduce (spec §12).
create or replace function public.fail(p_key text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_key;
end $$;

-- Devuelve el usuario actual. La API solo abre la sesión completa tras el 2FA, si la cuenta lo usa.
create or replace function public.require_user() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
begin
  if u is null then perform public.fail('NOT_AUTHENTICATED'); end if;
  return u;
end $$;

-- ¿Está libre el nick? Lo usa el registro antes de tener cuenta (rol anon).
create or replace function public.nick_available(p_nick text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_nick ~ '^[A-Za-z0-9_]{3,20}$'
    and not exists (select 1 from public.profiles p where lower(p.nickname::text) = lower(p_nick))
$$;
grant execute on function public.nick_available(text) to anon, authenticated;

-- Códigos de respaldo del 2FA: solo se guarda el hash (crypt de pgcrypto).
create table public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.mfa_recovery_codes enable row level security;
-- Sin políticas: solo se tocan desde las funciones de abajo.

-- Genera 8 códigos nuevos (borra los anteriores) y los devuelve en claro una sola vez.
create or replace function public.generate_recovery_codes() returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_user();
  alfabeto constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  codigos text[] := '{}';
  c text;
begin
  delete from public.mfa_recovery_codes where user_id = u;
  for i in 1..8 loop
    c := '';
    for j in 1..10 loop
      c := c || substr(alfabeto, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(alfabeto)), 1);
    end loop;
    c := substr(c, 1, 5) || '-' || substr(c, 6, 5);
    insert into public.mfa_recovery_codes (user_id, code_hash)
    values (u, extensions.crypt(c, extensions.gen_salt('bf', 6)));
    codigos := codigos || c;
  end loop;
  return codigos;
end $$;

-- Cuántos códigos de respaldo sin usar le quedan al usuario.
create or replace function public.recovery_codes_left() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.mfa_recovery_codes where user_id = auth.uid() and used_at is null
$$;

-- Consume un código de respaldo. Solo la llama la API, con su propio rol.
create or replace function public.consume_recovery_code(p_user uuid, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  fila uuid;
begin
  select id into fila from public.mfa_recovery_codes
   where user_id = p_user and used_at is null
     and code_hash = extensions.crypt(lower(trim(p_code)), code_hash)
   limit 1;
  if fila is null then return false; end if;
  update public.mfa_recovery_codes set used_at = now() where id = fila;
  return true;
end $$;
revoke execute on function public.consume_recovery_code(uuid, text) from public, anon, authenticated;

-- Buckets de Storage (spec §4.5). Las políticas de portraits y mesa-assets llegan con las mesas.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 2097152, array['image/webp', 'image/png', 'image/jpeg']),
  ('portraits', 'portraits', false, 2097152, array['image/webp', 'image/png', 'image/jpeg']),
  ('mesa-assets', 'mesa-assets', false, 2097152, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy avatars_own_write on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_own_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_own_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
