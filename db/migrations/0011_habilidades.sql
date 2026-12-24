-- Fase 6 · Habilidades (objetivos 24–27): activas y pasivas con dado de activación y mínimo,
-- efectos según el resultado, evoluciones en árbol sin ciclos, «Usar habilidad» (el costo se
-- cobra aunque la tirada falle, decisión 7) y contador de 20 corregible por jugador y máster.

alter table public.skills add column kind text not null default 'activa' check (kind in ('activa', 'pasiva'));
alter table public.skills add column activation_die integer not null default 20 check (activation_die in (4, 6, 8, 10, 12, 20, 100));
alter table public.skills add column activation_min integer not null default 1 check (activation_min between 1 and 200);
alter table public.skills add column target_mode text not null default 'self' check (target_mode in ('self', 'one', 'many', 'group'));
-- Lista de EfectoSpec (sin resolver), como on_use de los ítems.
alter table public.skills add column effects jsonb not null default '[]'::jsonb check (jsonb_typeof(effects) = 'array');
-- Efectos según el resultado: [{from, to, effects: EfectoSpec[]}].
alter table public.skills add column outcomes jsonb not null default '[]'::jsonb check (jsonb_typeof(outcomes) = 'array');

-- ── Evoluciones en árbol (objetivo 25) ───────────────────────────────────────
create table public.skill_evolutions (
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  from_skill uuid not null references public.skills (id) on delete cascade,
  to_skill uuid not null references public.skills (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_skill, to_skill),
  check (from_skill <> to_skill)
);
alter table public.skill_evolutions enable row level security;
create policy skill_evolutions_master on public.skill_evolutions for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy skill_evolutions_member_read on public.skill_evolutions for select to authenticated using (public.is_member(mesa_id));

-- Una habilidad nunca termina evolucionando de sí misma: se rechaza cualquier ciclo.
create or replace function app_meta.evoluciones_sin_ciclos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select mesa_id from public.skills where id = new.from_skill) is distinct from new.mesa_id
     or (select mesa_id from public.skills where id = new.to_skill) is distinct from new.mesa_id then
    perform public.fail('INVALID_INPUT');
  end if;
  if exists (
    with recursive desde(s) as (
      select new.to_skill
      union
      select e.to_skill from public.skill_evolutions e join desde d on e.from_skill = d.s
    )
    select 1 from desde where s = new.from_skill
  ) then
    perform public.fail('EVOLUCION_CICLO');
  end if;
  return new;
end $$;
create trigger skill_evolutions_sin_ciclos before insert or update on public.skill_evolutions
  for each row execute function app_meta.evoluciones_sin_ciclos();

create or replace function public.evolve_skill(p_character_skill uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cs public.character_skills;
begin
  select * into cs from public.character_skills where id = p_character_skill for update;
  if cs.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(cs.mesa_id);
  if not exists (select 1 from public.skill_evolutions where from_skill = cs.skill_id and to_skill = p_to) then
    perform public.fail('NO_ES_EVOLUCION');
  end if;
  if exists (select 1 from public.character_skills x where x.skill_id = p_to
               and x.character_id is not distinct from cs.character_id and x.npc_id is not distinct from cs.npc_id) then
    perform public.fail('YA_LA_TIENE');
  end if;
  perform public.mark_via_rpc();
  update public.character_skills set skill_id = p_to, twenties = 0 where id = cs.id;
  if cs.character_id is not null then
    perform public.emit_event(cs.mesa_id, 'skill_evolved', (select user_id from public.characters where id = cs.character_id),
      jsonb_build_object('character_name', (select name from public.characters where id = cs.character_id),
        'from_name', (select name from public.skills where id = cs.skill_id), 'skill_name', (select name from public.skills where id = p_to)));
  end if;
end $$;

-- ── Recurso disponible (para cobrar el costo) ────────────────────────────────
-- Máximo = base de las reglas o el del máster + modificadores de lo equipado en ranuras que
-- aplican bonos + buffos; disponible = máximo − gastado. Espejo del cálculo de la hoja.
create or replace function app_meta.recurso_disponible(p_character uuid, p_npc uuid, p_key text) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  mesa uuid := coalesce((select mesa_id from public.characters where id = p_character), (select mesa_id from public.npcs where id = p_npc));
  cfg jsonb := (select config from public.mesas where id = mesa);
  base int := (select (r ->> 'base')::int from jsonb_array_elements(cfg -> 'resources') r where r ->> 'key' = p_key);
  maximo int;
  gastado int;
  equipo int;
begin
  if base is null then perform public.fail('INVALID_INPUT'); end if;
  select coalesce(sum((m ->> 'value')::int), 0) into equipo
    from public.holdings h
    join public.items i on i.id = h.item_id
    cross join lateral jsonb_array_elements(i.modifiers) m
   where h.location = 'equipado' and (h.character_id = p_character or h.npc_id = p_npc)
     and m ->> 'target' = 'resource:' || p_key
     and exists (select 1 from jsonb_array_elements(cfg -> 'equipmentSlots') s where s ->> 'key' = h.slot and coalesce((s ->> 'allowsModifiers')::boolean, true));
  if p_character is not null then
    select coalesce((resource_overrides ->> p_key)::int, base) + equipo + coalesce((buffs ->> ('resource:' || p_key))::int, 0),
           coalesce((resource_spent ->> p_key)::int, 0)
      into maximo, gastado from public.characters where id = p_character;
  else
    select base + equipo + coalesce((buffs ->> ('resource:' || p_key))::int, 0), coalesce((resource_spent ->> p_key)::int, 0)
      into maximo, gastado from public.npcs where id = p_npc;
  end if;
  return maximo - gastado;
end $$;

-- ── Usar habilidad (objetivo 27) ──────────────────────────────────────────────
-- p_roll: lo que salió en el dado de activación (o p_virtual para tirarlo en el servidor).
-- p_targets: [{character_id} | {npc_id}] cuando no es solo a uno mismo.
-- p_tiradas: por cada efecto que se aplicará, {amount?, turns?} con lo que salió.
create or replace function public.use_skill(
  p_character_skill uuid, p_roll integer, p_virtual boolean default false, p_targets jsonb default '[]'::jsonb, p_tiradas jsonb default '[]'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cs public.character_skills;
  sk public.skills;
  sacado int := p_roll;
  total int;
  activa boolean;
  veinte boolean;
  efectos jsonb;
  fila jsonb;
  resueltos jsonb := '[]'::jsonb;
  spec jsonb;
  destinos jsonb := '[]'::jsonb;
  d jsonb;
  r record;
  i int := 0;
  quien text;
begin
  perform public.require_user();
  select * into cs from public.character_skills where id = p_character_skill for update;
  if cs.id is null then perform public.fail('NOT_FOUND'); end if;
  if cs.character_id is not null then
    if not public.can_play(cs.character_id) then perform public.fail('FORBIDDEN'); end if;
  else
    perform public.require_master(cs.mesa_id);
  end if;
  if public.mesa_cerrada(cs.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  select * into sk from public.skills where id = cs.skill_id;
  if sk.kind <> 'activa' then perform public.fail('HABILIDAD_PASIVA'); end if;

  -- Si falta recurso para el costo, no se usa y no pasa nada.
  if sk.cost_amount is not null and sk.cost_amount > 0 and sk.cost_resource is not null
     and exists (select 1 from jsonb_array_elements((select config from public.mesas where id = cs.mesa_id) -> 'resources') x where x ->> 'key' = sk.cost_resource) then
    if app_meta.recurso_disponible(cs.character_id, cs.npc_id, sk.cost_resource) < sk.cost_amount then
      perform public.fail('SIN_RECURSO');
    end if;
  end if;

  -- A quién afecta.
  if sk.target_mode = 'self' then
    destinos := jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('character_id', cs.character_id, 'npc_id', cs.npc_id)));
  else
    if jsonb_typeof(p_targets) <> 'array' or jsonb_array_length(p_targets) = 0 then perform public.fail('ELIGE_OBJETIVO'); end if;
    if sk.target_mode = 'one' and jsonb_array_length(p_targets) <> 1 then perform public.fail('ELIGE_OBJETIVO'); end if;
    for d in select x from jsonb_array_elements(p_targets) x loop
      select * into r from public.recipient_of(cs.mesa_id, d);
      destinos := destinos || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('character_id', r.character_id, 'npc_id', r.npc_id)));
    end loop;
  end if;

  -- Tirada de activación: dado físico (se valida el rango) o virtual (en el servidor).
  if coalesce(p_virtual, false) then
    sacado := app_meta.tirar(sk.activation_die);
  elsif sacado is null or sacado < 1 or sacado > sk.activation_die then
    perform public.fail('TIRADA_FUERA_DE_RANGO');
  end if;
  total := sacado + cs.dice_bonus;
  activa := total >= sk.activation_min;
  veinte := sk.activation_die = 20 and sacado = 20;

  -- El costo se cobra siempre (decisión 7), aunque la tirada no llegue al mínimo.
  perform public.mark_via_rpc();
  if sk.cost_amount is not null and sk.cost_amount > 0 and sk.cost_resource is not null then
    if cs.character_id is not null then
      update public.characters set resource_spent = resource_spent || jsonb_build_object(sk.cost_resource, coalesce((resource_spent ->> sk.cost_resource)::int, 0) + sk.cost_amount)
       where id = cs.character_id and exists (select 1 from jsonb_array_elements((select config from public.mesas where id = cs.mesa_id) -> 'resources') x where x ->> 'key' = sk.cost_resource);
    else
      update public.npcs set resource_spent = resource_spent || jsonb_build_object(sk.cost_resource, coalesce((resource_spent ->> sk.cost_resource)::int, 0) + sk.cost_amount)
       where id = cs.npc_id;
    end if;
  end if;
  if veinte and cs.character_id is not null then perform public.add_twenty(cs.id); end if;

  if activa then
    -- La fila de resultados que corresponde al total; si no hay tabla o ninguna fila aplica,
    -- los efectos generales.
    select x into fila from jsonb_array_elements(sk.outcomes) x
     where total between (x ->> 'from')::int and coalesce((x ->> 'to')::int, (x ->> 'from')::int) limit 1;
    efectos := coalesce(fila -> 'effects', sk.effects);
    for spec in select x from jsonb_array_elements(efectos) x loop
      resueltos := resueltos || jsonb_build_array(app_meta.resolver_efecto(spec, coalesce(p_tiradas, '[]'::jsonb) -> i, coalesce(p_virtual, false)));
      i := i + 1;
    end loop;
    for d in select x from jsonb_array_elements(destinos) x loop
      for spec in select x from jsonb_array_elements(resueltos) x loop
        perform app_meta.aplicar_efecto(cs.mesa_id, public.try_uuid(d ->> 'character_id'), public.try_uuid(d ->> 'npc_id'), spec, 'skill', sk.id, sk.name);
      end loop;
    end loop;
  end if;

  quien := coalesce((select name from public.characters where id = cs.character_id), (select name from public.npcs where id = cs.npc_id));
  perform public.emit_event(cs.mesa_id, 'skill_used', public.mesa_master(cs.mesa_id), jsonb_build_object(
    'character_name', quien, 'skill_name', sk.name, 'natural', sacado, 'total', total, 'activated', activa, 'virtual', coalesce(p_virtual, false)));
  if activa then
    for d in select x from jsonb_array_elements(destinos) x loop
      if d ? 'character_id' and (d ->> 'character_id')::uuid is distinct from cs.character_id then
        perform public.emit_event(cs.mesa_id, 'skill_hit', (select user_id from public.characters where id = (d ->> 'character_id')::uuid),
          jsonb_build_object('character_name', quien, 'skill_name', sk.name));
      end if;
    end loop;
  end if;
  return jsonb_build_object('natural', sacado, 'total', total, 'activated', activa, 'twenty', veinte, 'effects', resueltos,
    'cost', jsonb_build_object('resource', sk.cost_resource, 'amount', sk.cost_amount));
end $$;

-- Corregir el contador de 20 con + y − (jugador dueño y máster); queda en el historial.
create or replace function public.adjust_twenty(p_character_skill uuid, p_delta integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cs public.character_skills;
  nuevo int;
begin
  select * into cs from public.character_skills where id = p_character_skill for update;
  if cs.id is null then perform public.fail('NOT_FOUND'); end if;
  if p_delta not in (-1, 1) then perform public.fail('INVALID_INPUT'); end if;
  if cs.character_id is not null then
    if not public.can_play(cs.character_id) then perform public.fail('FORBIDDEN'); end if;
  else
    perform public.require_master(cs.mesa_id);
  end if;
  if p_delta = 1 and cs.character_id is not null then return public.add_twenty(cs.id); end if;
  perform public.mark_via_rpc();
  update public.character_skills set twenties = greatest(0, twenties + p_delta) where id = cs.id returning twenties into nuevo;
  return nuevo;
end $$;
