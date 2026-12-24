-- Plataforma (spec de migración §3): lo que la base necesita antes del juego. Roles con los que
-- corre cada petición, cuentas y sesiones (esquema auth) y archivos (esquema storage).
-- Corre igual en Postgres (Railway) y en PGlite (desarrollo y pruebas).

create schema if not exists extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app_meta;

-- Roles de las peticiones: anon (sin sesión) y authenticated (con sesión completa). La API se
-- conecta con su propio usuario y en cada petición hace `set local role` a uno de estos dos.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin execute format('grant anon, authenticated to %I', current_user); end $$;

grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;

-- ── Cuentas ──────────────────────────────────────────────────────────────────
-- Solo la API toca estas tablas. Los roles de petición solo pueden llamar a auth.uid().
create schema if not exists auth;
revoke all on schema auth from public;
grant usage on schema auth to anon, authenticated;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  password_hash text not null,
  email_confirmed_at timestamptz,
  -- Nombre, apellido y nick del registro: el trigger de 0001 los copia al perfil.
  signup_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Sesiones: en la cookie va un token aleatorio; aquí solo su SHA-256.
-- full = puede jugar · mfa = pasó la contraseña y falta el código · recovery = vino del enlace.
create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  stage text not null check (stage in ('full', 'mfa', 'recovery')),
  -- En una sesión de recuperación: ya confirmó el código del autenticador.
  mfa_ok boolean not null default false,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user_idx on auth.sessions (user_id);

-- Autenticadores TOTP. last_step evita aceptar dos veces el mismo código de 30 s.
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Autenticador' check (char_length(name) between 1 and 60),
  secret text not null,
  verified_at timestamptz,
  last_step bigint,
  created_at timestamptz not null default now()
);
create index mfa_factors_user_idx on auth.mfa_factors (user_id);

-- Códigos de un solo uso enviados por correo (6 dígitos o enlace). Solo se guarda el SHA-256.
create table auth.codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('signup', 'email_change', 'recovery')),
  target text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index codes_lookup_idx on auth.codes (purpose, target);

-- Usuario de la petición en curso. La API lo fija con set_config('app.user_id', …, true).
create or replace function auth.uid() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;

-- ── Archivos ─────────────────────────────────────────────────────────────────
-- Imágenes de hasta 2 MB guardadas en la propia base (un solo servicio y un solo respaldo).
create schema if not exists storage;
revoke all on schema storage from public;
grant usage on schema storage to anon, authenticated;

create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets (id),
  name text not null check (name !~ '(^/|\.\.|//)' and char_length(name) between 1 and 300),
  owner uuid,
  data bytea not null,
  content_type text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, name)
);
create index objects_owner_idx on storage.objects (owner);
alter table storage.objects enable row level security;

-- Respeta el tamaño y los tipos del bucket aunque alguien se salte la API.
create or replace function storage.validar_objeto() returns trigger
language plpgsql set search_path = '' as $$
declare
  b storage.buckets;
begin
  select * into b from storage.buckets where id = new.bucket_id;
  if b.file_size_limit is not null and octet_length(new.data) > b.file_size_limit then
    raise exception using errcode = 'P0001', message = 'FILE_TOO_LARGE';
  end if;
  if b.allowed_mime_types is not null and not (new.content_type = any (b.allowed_mime_types)) then
    raise exception using errcode = 'P0001', message = 'FILE_TYPE';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger objects_validar before insert or update on storage.objects
  for each row execute function storage.validar_objeto();

-- Carpetas de una ruta: 'mesa/personaje/retrato.webp' → {mesa, personaje}.
create or replace function storage.foldername(name text) returns text[]
language sql immutable set search_path = '' as $$
  select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
$$;

grant execute on all functions in schema storage to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
