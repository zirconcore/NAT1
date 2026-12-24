-- Fase 4 · Turnos y efectos (objetivos 17–20): motor de efectos temporales, dado justo en el
-- servidor, combate por turnos con iniciativa y desempates, buffos solo del máster y ajustes de
-- armor class por personaje y NPC.

alter table public.npcs add column resource_spent jsonb not null default '{}'::jsonb;
alter table public.npcs add column buffs jsonb not null default '{}'::jsonb;
alter table public.npcs add column ac_overrides jsonb not null default '{}'::jsonb;
alter table public.characters add column ac_overrides jsonb not null default '{}'::jsonb;

-- ── Dado justo ───────────────────────────────────────────────────────────────
-- gen_random_uuid() usa el generador fuerte del sistema; los 32 primeros bits de un UUID v4 son
-- aleatorios. Con rechazo de los valores que sobran cada cara sale con probabilidad exacta 1/n.
create or replace function app_meta.tirar(p_caras int) returns int
language plpgsql volatile set search_path = '' as $$
declare
  limite bigint;
  v bigint;
begin
  if p_caras is null or p_caras < 2 or p_caras > 1000 then perform public.fail('INVALID_INPUT'); end if;
  limite := (4294967296 / p_caras) * p_caras;
  loop
    v := ('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint;
    exit when v < limite;
  end loop;
  return (v % p_caras)::int + 1;
end $$;

-- NdM+K → {expr, rolls, plus, total}.
create or replace function app_meta.tirar_expresion(p_expr text) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  m text[] := regexp_match(replace(lower(coalesce(p_expr, '')), ' ', ''), '^(\d{1,2})?d(\d{1,4})([+-]\d{1,4})?$');
  n int;
  caras int;
  mas int;
  tiradas int[] := '{}';
begin
  if m is null then perform public.fail('DADO_INVALIDO'); end if;
  n := coalesce(m[1], '1')::int;
  caras := m[2]::int;
  mas := coalesce(m[3], '0')::int;
  if n < 1 or n > 20 then perform public.fail('DADO_INVALIDO'); end if;
  for i in 1 .. n loop tiradas := tiradas || app_meta.tirar(caras); end loop;
  return jsonb_build_object('expr', p_expr, 'rolls', to_jsonb(tiradas), 'plus', mas,
    'total', (select coalesce(sum(x), 0) from unnest(tiradas) x) + mas);
end $$;

-- Dado virtual para cualquier miembro: tira en el servidor y queda en los eventos de la mesa.
create or replace function public.roll_dice(p_mesa uuid, p_expr text, p_motivo text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  perform public.require_member(p_mesa);
  r := app_meta.tirar_expresion(p_expr);
  perform public.emit_event(p_mesa, 'die_roll', null,
    r || jsonb_build_object('nickname', public.my_nick(), 'motivo', left(coalesce(p_motivo, ''), 80)));
  return r;
end $$;

-- ── Efectos ──────────────────────────────────────────────────────────────────
create table public.effects (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  target text not null check (target ~ '^(stat|ac|resource|skill2|condition):[a-z][a-z0-9_]*$'),
  amount integer not null default 0 check (amount between -999 and 999),
  turns_left integer check (turns_left is null or turns_left between 1 and 999),
  until_combat_end boolean not null default false,
  source_kind text not null default 'master' check (source_kind in ('master', 'skill', 'item')),
  source_id uuid,
  source_label text not null default '' check (char_length(source_label) <= 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(character_id, npc_id) = 1)
);
create index effects_character on public.effects (character_id) where character_id is not null;
create index effects_npc on public.effects (npc_id) where npc_id is not null;
alter table public.effects enable row level security;
-- El máster ve todo; cada jugador, los efectos de su personaje. Se escriben solo por RPC.
create policy effects_select on public.effects for select to authenticated using (
  public.is_master(mesa_id)
  or exists (select 1 from public.characters c where c.id = character_id and c.user_id = auth.uid())
);

-- characters.buffs y npcs.buffs pasan a ser la suma de los efectos activos (no de los estados):
-- así la hoja se sigue calculando igual y los avisos en tiempo real llegan por la fila.
create or replace function app_meta.recalcular_buffs(p_character uuid, p_npc uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  suma jsonb;
  previo text := coalesce(current_setting('app.sistema', true), '');
begin
  select coalesce(jsonb_object_agg(target, total), '{}') into suma from (
    select target, sum(amount)::int as total from public.effects
     where (character_id = p_character or npc_id = p_npc) and target not like 'condition:%'
     group by target having sum(amount) <> 0
  ) x;
  perform set_config('app.sistema', 'on', true);
  perform public.mark_via_rpc();
  if p_character is not null then
    update public.characters set buffs = suma where id = p_character and buffs is distinct from suma;
  else
    update public.npcs set buffs = suma where id = p_npc and buffs is distinct from suma;
  end if;
  perform set_config('app.sistema', previo, true);
end $$;

create or replace function app_meta.efectos_cambian() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then perform app_meta.recalcular_buffs(old.character_id, old.npc_id); end if;
  if tg_op <> 'DELETE' then perform app_meta.recalcular_buffs(new.character_id, new.npc_id); end if;
  return null;
end $$;
create trigger efectos_cambian after insert or update or delete on public.effects
  for each row execute function app_meta.efectos_cambian();
select app_meta.vigilar_tabla('effects');

-- El caché de buffs no es un cambio de la persona: no va al historial ni se revierte.
create or replace function app_meta.registrar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  viejo jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  nuevo jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  fila jsonb := coalesce(nuevo, viejo);
  mesa uuid;
begin
  if tg_op = 'UPDATE' and (viejo - 'updated_at' - 'buffs') = (nuevo - 'updated_at' - 'buffs') then return null; end if;
  mesa := app_meta.mesa_de_fila(tg_table_name, fila);
  if mesa is null or not exists (select 1 from public.mesas where id = mesa) then return null; end if;
  insert into public.historial (mesa_id, actor_id, character_id, tabla, fila_id, op, antes, despues)
  values (
    mesa, auth.uid(),
    case when tg_table_name = 'characters' then public.try_uuid(fila ->> 'id') else public.try_uuid(fila ->> 'character_id') end,
    tg_table_name, (fila ->> 'id')::uuid, tg_op, viejo - 'buffs', nuevo - 'buffs'
  );
  return null;
end $$;

create or replace function public.historial_columnas(h public.historial) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select k from jsonb_object_keys(coalesce(h.despues, h.antes)) k
     where k not in ('updated_at', 'buffs') and (h.despues -> k) is distinct from (h.antes -> k)
  ) x
$$;

-- Los jugadores ya no editan buffos (objetivo 19) ni el armor class.
create or replace function public.characters_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.buffs is distinct from old.buffs and not public.via_rpc() then perform public.fail('FORBIDDEN_FIELD'); end if;
  if public.via_rpc() or public.is_master(old.mesa_id) then
    return new;
  end if;
  if new.status is distinct from old.status or new.review_comment is distinct from old.review_comment
     or new.approved_at is distinct from old.approved_at or new.submitted_at is distinct from old.submitted_at
     or new.archived_at is distinct from old.archived_at or new.resource_overrides is distinct from old.resource_overrides
     or new.resource_spent is distinct from old.resource_spent or new.user_id is distinct from old.user_id
     or new.mesa_id is distinct from old.mesa_id or new.por_ajustar is distinct from old.por_ajustar
     or new.ac_overrides is distinct from old.ac_overrides then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  if (new.base_stats is distinct from old.base_stats or new.race_id is distinct from old.race_id)
     and old.status not in ('draft', 'changes_requested') then
    perform public.fail('FORBIDDEN_FIELD');
  end if;
  return new;
end $$;

create or replace function public.npcs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.buffs is distinct from old.buffs and not public.via_rpc() then perform public.fail('FORBIDDEN_FIELD'); end if;
  return new;
end $$;
create trigger npcs_guard before update on public.npcs for each row execute function public.npcs_guard();

-- Los buffos que ya estaban puestos pasan a ser efectos del máster sin duración.
insert into public.effects (mesa_id, character_id, target, amount, source_kind, source_label)
select c.mesa_id, c.id, b.key, b.value::int, 'master', 'Buffo anterior'
  from public.characters c, jsonb_each_text(c.buffs) b
 where b.key ~ '^(stat|ac|resource|skill2):[a-z][a-z0-9_]*$' and b.value ~ '^-?\d{1,3}$' and b.value::int <> 0
   and exists (select 1 from public.mesas m where m.id = c.mesa_id);

-- ── Aplicar efectos ──────────────────────────────────────────────────────────
-- Especificación ya resuelta (las tiradas ya tienen su número):
--   {type:'buff', target, amount, turns?, untilCombatEnd?}
--   {type:'add_condition', condition, turns?, untilCombatEnd?}
--   {type:'remove_condition', conditions:[...]}
--   {type:'recover'|'damage', resource, amount}
create or replace function app_meta.aplicar_efecto(
  p_mesa uuid, p_character uuid, p_npc uuid, p_spec jsonb, p_kind text, p_source uuid, p_label text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tipo text := p_spec ->> 'type';
  turnos int := nullif(p_spec ->> 'turns', '')::int;
  hasta_fin boolean := coalesce((p_spec ->> 'untilCombatEnd')::boolean, false);
  cantidad int := coalesce(nullif(p_spec ->> 'amount', '')::int, 0);
  recurso text := p_spec ->> 'resource';
  cfg jsonb := (select config from public.mesas where id = p_mesa);
  delta int;
begin
  if num_nonnulls(p_character, p_npc) <> 1 then perform public.fail('INVALID_INPUT'); end if;
  if p_character is not null and not exists (select 1 from public.characters where id = p_character and mesa_id = p_mesa) then
    perform public.fail('NOT_FOUND');
  end if;
  if p_npc is not null and not exists (select 1 from public.npcs where id = p_npc and mesa_id = p_mesa) then
    perform public.fail('NOT_FOUND');
  end if;
  if turnos is not null and (turnos < 1 or turnos > 999) then perform public.fail('INVALID_INPUT'); end if;
  if tipo = 'buff' then
    if cantidad = 0 then return; end if;
    insert into public.effects (mesa_id, character_id, npc_id, target, amount, turns_left, until_combat_end, source_kind, source_id, source_label, created_by)
    values (p_mesa, p_character, p_npc, p_spec ->> 'target', cantidad, turnos, hasta_fin, p_kind, p_source, left(coalesce(p_label, ''), 80), auth.uid());
  elsif tipo = 'add_condition' then
    if not exists (select 1 from jsonb_array_elements(cfg -> 'conditions') e where e ->> 'key' = p_spec ->> 'condition') then
      perform public.fail('INVALID_INPUT');
    end if;
    -- Un mismo estado no se acumula: se renueva la duración.
    delete from public.effects where target = 'condition:' || (p_spec ->> 'condition')
       and (character_id = p_character or npc_id = p_npc);
    insert into public.effects (mesa_id, character_id, npc_id, target, amount, turns_left, until_combat_end, source_kind, source_id, source_label, created_by)
    values (p_mesa, p_character, p_npc, 'condition:' || (p_spec ->> 'condition'), 0, turnos, hasta_fin, p_kind, p_source, left(coalesce(p_label, ''), 80), auth.uid());
  elsif tipo = 'remove_condition' then
    delete from public.effects
     where (character_id = p_character or npc_id = p_npc)
       and target in (select 'condition:' || x from jsonb_array_elements_text(coalesce(p_spec -> 'conditions', '[]')) x);
  elsif tipo in ('recover', 'damage') then
    if recurso is null or not exists (select 1 from jsonb_array_elements(cfg -> 'resources') e where e ->> 'key' = recurso) then
      perform public.fail('INVALID_INPUT');
    end if;
    delta := case when tipo = 'damage' then abs(cantidad) else -abs(cantidad) end;
    perform public.mark_via_rpc();
    if p_character is not null then
      update public.characters
         set resource_spent = resource_spent || jsonb_build_object(recurso, greatest(0, coalesce((resource_spent ->> recurso)::int, 0) + delta))
       where id = p_character;
    else
      update public.npcs
         set resource_spent = resource_spent || jsonb_build_object(recurso, greatest(0, coalesce((resource_spent ->> recurso)::int, 0) + delta))
       where id = p_npc;
    end if;
  else
    perform public.fail('INVALID_INPUT');
  end if;
end $$;
revoke execute on function app_meta.aplicar_efecto(uuid, uuid, uuid, jsonb, text, uuid, text) from public;

create or replace function public.apply_effect(p_character uuid, p_npc uuid, p_spec jsonb, p_label text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  mesa uuid := coalesce((select mesa_id from public.characters where id = p_character), (select mesa_id from public.npcs where id = p_npc));
begin
  if mesa is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(mesa);
  perform app_meta.aplicar_efecto(mesa, p_character, p_npc, p_spec, 'master', null, coalesce(nullif(trim(p_label), ''), 'Máster'));
  if p_character is not null then
    perform public.emit_event(mesa, 'effect', (select user_id from public.characters where id = p_character),
      jsonb_build_object('character_name', (select name from public.characters where id = p_character), 'label', p_label, 'spec', p_spec));
  end if;
end $$;

create or replace function public.remove_effect(p_effect uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mesa uuid := (select mesa_id from public.effects where id = p_effect);
begin
  if mesa is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(mesa);
  delete from public.effects where id = p_effect;
end $$;

-- ── Armor class editable por el máster (objetivo 20) ─────────────────────────
create or replace function public.set_ac_override(
  p_character uuid, p_npc uuid, p_key text, p_base integer, p_ajuste integer, p_motivo text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mesa uuid := coalesce((select mesa_id from public.characters where id = p_character), (select mesa_id from public.npcs where id = p_npc));
  valor jsonb;
begin
  if mesa is null or num_nonnulls(p_character, p_npc) <> 1 then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(mesa);
  if not exists (select 1 from jsonb_array_elements((select config from public.mesas where id = mesa) -> 'armorClass') a where a ->> 'key' = p_key) then
    perform public.fail('INVALID_INPUT');
  end if;
  if (p_base is not null and (p_base < -99 or p_base > 999)) or (p_ajuste is not null and (p_ajuste < -99 or p_ajuste > 99)) then
    perform public.fail('INVALID_INPUT');
  end if;
  valor := jsonb_strip_nulls(jsonb_build_object('base', p_base, 'ajuste', nullif(p_ajuste, 0), 'motivo', nullif(left(trim(coalesce(p_motivo, '')), 80), '')));
  perform public.mark_via_rpc();
  if p_character is not null then
    update public.characters set ac_overrides = case when valor = '{}' then ac_overrides - p_key else ac_overrides || jsonb_build_object(p_key, valor) end
     where id = p_character;
  else
    update public.npcs set ac_overrides = case when valor = '{}' then ac_overrides - p_key else ac_overrides || jsonb_build_object(p_key, valor) end
     where id = p_npc;
  end if;
end $$;

-- ── Combate por turnos (objetivo 18) ─────────────────────────────────────────
create table public.combats (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  status text not null default 'iniciativa' check (status in ('iniciativa', 'en_curso', 'terminado')),
  round integer not null default 0,
  current_index integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);
create unique index combats_uno_activo on public.combats (mesa_id) where status <> 'terminado';
create trigger combats_updated_at before update on public.combats for each row execute function public.set_updated_at();

create table public.combat_participants (
  id uuid primary key default gen_random_uuid(),
  combat_id uuid not null references public.combats (id) on delete cascade,
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  npc_id uuid references public.npcs (id) on delete cascade,
  name text not null,
  initiative integer check (initiative is null or initiative between -50 and 200),
  -- Tiradas de desempate en orden; se agrega una por cada ronda de empate.
  tiebreak integer[] not null default '{}',
  virtual boolean not null default false,
  order_index integer,
  created_at timestamptz not null default now(),
  check (num_nonnulls(character_id, npc_id) = 1)
);
create unique index combat_participants_uno on public.combat_participants (combat_id, coalesce(character_id, npc_id));
alter table public.combats enable row level security;
alter table public.combat_participants enable row level security;
create policy combats_select on public.combats for select to authenticated using (public.is_member(mesa_id));
create policy combat_participants_select on public.combat_participants for select to authenticated using (public.is_member(mesa_id));

-- Quien tiene que tirar para desempatar: su lista de desempates es prefijo de la de otro con la
-- misma iniciativa (espejo de necesitaDesempate() en src/domain/rules/turnos.ts).
create or replace function public.participant_needs_tiebreak(p public.combat_participants) returns boolean
language sql stable set search_path = '' as $$
  select p.initiative is not null and exists (
    select 1 from public.combat_participants q
     where q.combat_id = p.combat_id and q.id <> p.id and q.initiative = p.initiative
       and q.tiebreak[1:cardinality(p.tiebreak)] = p.tiebreak
  )
$$;

create or replace function app_meta.combate_de(p_combat uuid, p_estado text) returns public.combats
language plpgsql security definer set search_path = '' as $$
declare
  c public.combats;
begin
  select * into c from public.combats where id = p_combat for update;
  if c.id is null then perform public.fail('NOT_FOUND'); end if;
  if p_estado is not null and c.status <> p_estado then perform public.fail('INVALID_STATE'); end if;
  return c;
end $$;

create or replace function public.start_combat(p_mesa uuid, p_characters jsonb, p_npcs jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.require_master(p_mesa);
  combate uuid;
begin
  if public.mesa_cerrada(p_mesa) then perform public.fail('MESA_CERRADA'); end if;
  if jsonb_typeof(coalesce(p_characters, '[]')) <> 'array' or jsonb_typeof(coalesce(p_npcs, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_characters, '[]')) + jsonb_array_length(coalesce(p_npcs, '[]')) = 0 then
    perform public.fail('INVALID_INPUT');
  end if;
  if exists (select 1 from public.combats where mesa_id = p_mesa and status <> 'terminado') then perform public.fail('COMBATE_ACTIVO'); end if;
  insert into public.combats (mesa_id, created_by) values (p_mesa, u) returning id into combate;
  insert into public.combat_participants (combat_id, mesa_id, character_id, name)
    select combate, p_mesa, c.id, c.name from public.characters c
     where c.id in (select public.try_uuid(x) from jsonb_array_elements_text(coalesce(p_characters, '[]')) x)
       and c.mesa_id = p_mesa and c.archived_at is null;
  insert into public.combat_participants (combat_id, mesa_id, npc_id, name)
    select combate, p_mesa, n.id, n.name from public.npcs n
     where n.id in (select public.try_uuid(x) from jsonb_array_elements_text(coalesce(p_npcs, '[]')) x) and n.mesa_id = p_mesa;
  perform public.emit_event(p_mesa, 'combat_started', null, '{}'::jsonb);
  return combate;
end $$;

-- Puede tirar por un participante: el máster por todos, cada jugador por su personaje.
create or replace function app_meta.puede_tirar(p public.combat_participants) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_master(p.mesa_id) then return; end if;
  if p.character_id is null or not exists (select 1 from public.characters where id = p.character_id and user_id = auth.uid()) then
    perform public.fail('FORBIDDEN');
  end if;
end $$;

create or replace function public.set_initiative(p_participant uuid, p_value integer, p_virtual boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  p public.combat_participants;
  c public.combats;
  v int := p_value;
begin
  select * into p from public.combat_participants where id = p_participant;
  if p.id is null then perform public.fail('NOT_FOUND'); end if;
  perform app_meta.puede_tirar(p);
  c := app_meta.combate_de(p.combat_id, null);
  if c.status = 'terminado' or (c.status = 'en_curso' and p.order_index is not null) then perform public.fail('INVALID_STATE'); end if;
  if coalesce(p_virtual, false) then
    v := app_meta.tirar(20);
    perform public.emit_event(p.mesa_id, 'die_roll', null,
      jsonb_build_object('nickname', public.my_nick(), 'motivo', 'Iniciativa de ' || p.name, 'rolls', jsonb_build_array(v), 'plus', 0, 'total', v, 'expr', '1d20'));
  end if;
  if v is null or v < -50 or v > 200 then perform public.fail('INVALID_INPUT'); end if;
  -- Al cambiar la iniciativa se reinician los desempates de quienes estaban empatados.
  update public.combat_participants set tiebreak = '{}'
   where combat_id = p.combat_id and (id = p.id or initiative in (p.initiative, v));
  update public.combat_participants set initiative = v, virtual = coalesce(p_virtual, false) where id = p.id;
  return v;
end $$;

create or replace function public.set_tiebreak(p_participant uuid, p_value integer, p_virtual boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  p public.combat_participants;
  v int := p_value;
begin
  select * into p from public.combat_participants where id = p_participant;
  if p.id is null then perform public.fail('NOT_FOUND'); end if;
  perform app_meta.puede_tirar(p);
  perform app_meta.combate_de(p.combat_id, 'iniciativa');
  if not public.participant_needs_tiebreak(p) then perform public.fail('INVALID_STATE'); end if;
  if coalesce(p_virtual, false) then
    v := app_meta.tirar(20);
    perform public.emit_event(p.mesa_id, 'die_roll', null,
      jsonb_build_object('nickname', public.my_nick(), 'motivo', 'Desempate de ' || p.name, 'rolls', jsonb_build_array(v), 'plus', 0, 'total', v, 'expr', '1d20'));
  end if;
  if v is null or v < 1 or v > 100 then perform public.fail('INVALID_INPUT'); end if;
  update public.combat_participants set tiebreak = tiebreak || v where id = p.id;
  return v;
end $$;

create or replace function public.roll_npc_initiatives(p_combat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.combats := app_meta.combate_de(p_combat, null);
  p public.combat_participants;
  v int;
begin
  perform public.require_master(c.mesa_id);
  for p in select * from public.combat_participants where combat_id = p_combat and npc_id is not null and initiative is null loop
    v := app_meta.tirar(20);
    update public.combat_participants set initiative = v, virtual = true where id = p.id;
  end loop;
  -- Desempates de NPC: se tiran solos hasta que no quede ninguno pendiente entre NPC.
  for i in 1 .. 50 loop
    exit when not exists (select 1 from public.combat_participants q where q.combat_id = p_combat and q.npc_id is not null and public.participant_needs_tiebreak(q));
    for p in select * from public.combat_participants q where q.combat_id = p_combat and q.npc_id is not null and public.participant_needs_tiebreak(q) loop
      update public.combat_participants set tiebreak = tiebreak || app_meta.tirar(20) where id = p.id;
    end loop;
  end loop;
end $$;

-- Daño o curación por turno de los estados del participante, al empezar su turno.
create or replace function app_meta.inicio_de_turno(p public.combat_participants) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record;
begin
  for e in
    select s -> 'perTurn' ->> 'resource' as recurso, (s -> 'perTurn' ->> 'amount')::int as cantidad, s ->> 'name' as nombre
      from public.effects f
      join public.mesas m on m.id = f.mesa_id
      cross join lateral jsonb_array_elements(m.config -> 'conditions') s
     where (f.character_id = p.character_id or f.npc_id = p.npc_id)
       and f.target = 'condition:' || (s ->> 'key') and s ? 'perTurn'
  loop
    perform app_meta.aplicar_efecto(p.mesa_id, p.character_id, p.npc_id,
      jsonb_build_object('type', case when e.cantidad < 0 then 'damage' else 'recover' end, 'resource', e.recurso, 'amount', abs(e.cantidad)),
      'master', null, e.nombre);
  end loop;
end $$;

-- Fin del turno del participante: sus efectos con duración pierden un turno y se van al llegar a 0.
create or replace function app_meta.fin_de_turno(p public.combat_participants) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.effects where (character_id = p.character_id or npc_id = p.npc_id) and turns_left = 1;
  update public.effects set turns_left = turns_left - 1
   where (character_id = p.character_id or npc_id = p.npc_id) and turns_left > 1;
end $$;

create or replace function public.begin_rounds(p_combat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.combats := app_meta.combate_de(p_combat, 'iniciativa');
  primero public.combat_participants;
begin
  perform public.require_master(c.mesa_id);
  if exists (select 1 from public.combat_participants where combat_id = p_combat and initiative is null) then perform public.fail('FALTAN_TIRADAS'); end if;
  if exists (select 1 from public.combat_participants q where q.combat_id = p_combat and public.participant_needs_tiebreak(q)) then
    perform public.fail('EMPATE_PENDIENTE');
  end if;
  update public.combat_participants p set order_index = o.n - 1
    from (select id, row_number() over (order by initiative desc, tiebreak desc, name, id) as n from public.combat_participants where combat_id = p_combat) o
   where p.id = o.id;
  update public.combats set status = 'en_curso', round = 1, current_index = 0 where id = p_combat;
  select * into primero from public.combat_participants where combat_id = p_combat and order_index = 0;
  perform app_meta.inicio_de_turno(primero);
  perform public.emit_event(c.mesa_id, 'combat_round', null, jsonb_build_object('round', 1));
end $$;

create or replace function public.next_turn(p_combat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.combats := app_meta.combate_de(p_combat, 'en_curso');
  actual public.combat_participants;
  siguiente public.combat_participants;
  total int;
  idx int;
  ronda int := c.round;
begin
  perform public.require_master(c.mesa_id);
  if public.mesa_cerrada(c.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  select count(*) into total from public.combat_participants where combat_id = p_combat and order_index is not null;
  if total = 0 then perform public.fail('INVALID_STATE'); end if;
  select * into actual from public.combat_participants where combat_id = p_combat and order_index = c.current_index;
  if actual.id is not null then perform app_meta.fin_de_turno(actual); end if;
  idx := c.current_index + 1;
  if idx >= total then idx := 0; ronda := ronda + 1; end if;
  update public.combats set current_index = idx, round = ronda where id = p_combat;
  select * into siguiente from public.combat_participants where combat_id = p_combat and order_index = idx;
  perform app_meta.inicio_de_turno(siguiente);
  if ronda <> c.round then perform public.emit_event(c.mesa_id, 'combat_round', null, jsonb_build_object('round', ronda)); end if;
end $$;

-- Reordena order_index 0..n-1 sin huecos, conservando el orden.
create or replace function app_meta.compactar_orden(p_combat uuid) returns void
language sql security definer set search_path = '' as $$
  update public.combat_participants p set order_index = o.n - 1
    from (select id, row_number() over (order by order_index) as n from public.combat_participants
           where combat_id = p_combat and order_index is not null) o
   where p.id = o.id
$$;

create or replace function public.add_participant(p_combat uuid, p_character uuid, p_npc uuid, p_initiative integer default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.combats := app_meta.combate_de(p_combat, null);
  nuevo uuid;
  nombre text;
begin
  perform public.require_master(c.mesa_id);
  if c.status = 'terminado' or num_nonnulls(p_character, p_npc) <> 1 then perform public.fail('INVALID_STATE'); end if;
  nombre := coalesce((select name from public.characters where id = p_character and mesa_id = c.mesa_id),
                     (select name from public.npcs where id = p_npc and mesa_id = c.mesa_id));
  if nombre is null then perform public.fail('NOT_FOUND'); end if;
  insert into public.combat_participants (combat_id, mesa_id, character_id, npc_id, name, initiative, order_index)
  values (p_combat, c.mesa_id, p_character, p_npc, nombre, p_initiative,
          case when c.status = 'en_curso' then (select coalesce(max(order_index), -1) + 1 from public.combat_participants where combat_id = p_combat) end)
  returning id into nuevo;
  return nuevo;
end $$;

create or replace function public.remove_participant(p_participant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.combat_participants;
  c public.combats;
  total int;
begin
  select * into p from public.combat_participants where id = p_participant;
  if p.id is null then perform public.fail('NOT_FOUND'); end if;
  c := app_meta.combate_de(p.combat_id, null);
  perform public.require_master(c.mesa_id);
  delete from public.combat_participants where id = p.id;
  if c.status = 'en_curso' and p.order_index is not null then
    perform app_meta.compactar_orden(c.id);
    select count(*) into total from public.combat_participants where combat_id = c.id and order_index is not null;
    update public.combats set current_index = case
        when total = 0 then 0
        when p.order_index < c.current_index then c.current_index - 1
        when c.current_index >= total then 0
        else c.current_index end
     where id = c.id;
  end if;
end $$;

create or replace function public.move_participant(p_participant uuid, p_delta integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.combat_participants;
  c public.combats;
  otro public.combat_participants;
begin
  select * into p from public.combat_participants where id = p_participant;
  if p.id is null or p.order_index is null or p_delta not in (-1, 1) then perform public.fail('INVALID_INPUT'); end if;
  c := app_meta.combate_de(p.combat_id, 'en_curso');
  perform public.require_master(c.mesa_id);
  select * into otro from public.combat_participants where combat_id = p.combat_id and order_index = p.order_index + p_delta;
  if otro.id is null then return; end if;
  update public.combat_participants set order_index = case when id = p.id then otro.order_index else p.order_index end where id in (p.id, otro.id);
  -- El turno sigue con quien lo tenía.
  if c.current_index = p.order_index then update public.combats set current_index = otro.order_index where id = c.id;
  elsif c.current_index = otro.order_index then update public.combats set current_index = p.order_index where id = c.id;
  end if;
end $$;

-- Terminar: lo que dura «hasta el fin del combate» siempre se va; los efectos por turnos se
-- quitan solo si el máster lo pide.
create or replace function public.end_combat(p_combat uuid, p_quitar_temporales boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.combats := app_meta.combate_de(p_combat, null);
begin
  perform public.require_master(c.mesa_id);
  if c.status = 'terminado' then perform public.fail('INVALID_STATE'); end if;
  delete from public.effects e using public.combat_participants p
   where p.combat_id = p_combat and (e.character_id = p.character_id or e.npc_id = p.npc_id)
     and (e.until_combat_end or (coalesce(p_quitar_temporales, false) and e.turns_left is not null));
  update public.combats set status = 'terminado', ended_at = now() where id = p_combat;
  perform public.emit_event(c.mesa_id, 'combat_ended', null, '{}'::jsonb);
end $$;
