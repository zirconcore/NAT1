-- Esquema base de Grimorio (spec §4.1 y §7). Corre igual en Postgres (Railway) y en PGlite.

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text not null check (char_length(last_name) between 1 and 60),
  nickname extensions.citext not null unique check (nickname ~ '^[A-Za-z0-9_]{3,20}$'),
  avatar_path text,
  accepted_privacy_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

-- Cada quien lee y edita su propio perfil; los de otros se ven al compartir mesa (0003).
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Crea el perfil con los datos que el registro guarda en auth.users.signup_meta.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, first_name, last_name, nickname)
  values (
    new.id,
    new.signup_meta ->> 'first_name',
    new.signup_meta ->> 'last_name',
    new.signup_meta ->> 'nickname'
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
