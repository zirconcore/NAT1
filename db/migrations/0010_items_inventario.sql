-- Fase 5 · Ítems, inventario e intercambios (objetivos 21–23): formulario por categoría con valor,
-- usos y efectos al usar, conjuntos con bono, solo el máster entrega, dinero en varias
-- denominaciones (guardado en la unidad mínima) e intercambios con contraofertas.

-- ── Conjuntos de equipo ───────────────────────────────────────────────────────
create table public.item_sets (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  -- [{target: 'stat:x' | 'ac:x' | 'resource:x' | 'skill2:x', value: int}]
  bonus jsonb not null default '[]'::jsonb check (jsonb_typeof(bonus) = 'array'),
  piece_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger item_sets_updated_at before update on public.item_sets for each row execute function public.set_updated_at();
alter table public.item_sets enable row level security;
create policy item_sets_master on public.item_sets for all to authenticated
  using (public.is_master(mesa_id)) with check (public.is_master(mesa_id));
create policy item_sets_member_read on public.item_sets for select to authenticated using (public.is_member(mesa_id));

-- ── Ítems por categoría ───────────────────────────────────────────────────────
alter table public.items add column category text not null default 'otro' check (category ~ '^[a-z][a-z0-9_]*$');
alter table public.items add column value bigint not null default 0 check (value >= 0);
alter table public.items add column uses integer not null default 1 check (uses between 1 and 999);
alter table public.items add column on_use jsonb not null default '[]'::jsonb check (jsonb_typeof(on_use) = 'array');
alter table public.items add column content text not null default '';
alter table public.items add column content_image text;
alter table public.items add column set_id uuid references public.item_sets (id) on delete set null;

-- El texto libre de «Efectos» pasa al final de la descripción; cada ítem recibe una categoría
-- según su ranura (los que tienen ranura quedan como equipables).
update public.items set
  description = case when coalesce(effects, '') = '' then description
                     when description = '' then 'Efectos: ' || effects
                     else description || E'\n\nEfectos: ' || effects end,
  category = case
    when slot is null then 'otro'
    when slot ~ 'arma|mano' then 'arma'
    when slot ~ 'escudo' then 'escudo'
    when slot ~ 'casco|cabeza|torso|pecho|armadura|piernas|botas|pies|guantes|manos|brazos' then 'armadura'
    when slot ~ 'capa|ropa|cuerpo' then 'ropa'
    else 'accesorio' end;
alter table public.items drop column effects;

create or replace function app_meta.contar_piezas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.set_id is not null then
    update public.item_sets set piece_count = (select count(*) from public.items where set_id = old.set_id) where id = old.set_id;
  end if;
  if tg_op <> 'DELETE' and new.set_id is not null then
    update public.item_sets set piece_count = (select count(*) from public.items where set_id = new.set_id) where id = new.set_id;
  end if;
  return null;
end $$;
create trigger items_contar_piezas after insert or update of set_id or delete on public.items
  for each row execute function app_meta.contar_piezas();

-- Categoría nueva desde el formulario de ítem (objetivo 15).
create or replace function public.add_item_category(p_mesa uuid, p_name text, p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  nombre text := trim(coalesce(p_name, ''));
  base text;
  clave text;
  n int := 2;
  cfg jsonb;
begin
  perform public.require_master(p_mesa);
  if char_length(nombre) not between 1 and 40 or p_kind not in ('equipable', 'consumible', 'documento', 'comun') then
    perform public.fail('INVALID_INPUT');
  end if;
  select config into cfg from public.mesas where id = p_mesa for update;
  base := coalesce(nullif(regexp_replace(lower(translate(nombre, 'áéíóúÁÉÍÓÚñÑüÜ', 'aeiouaeiounnuu')), '[^a-z0-9]+', '_', 'g'), ''), 'categoria');
  base := trim(both '_' from base);
  if base !~ '^[a-z]' then base := 'c_' || base; end if;
  clave := base;
  while exists (select 1 from jsonb_array_elements(cfg -> 'itemCategories') e where e ->> 'key' = clave) loop
    clave := base || '_' || n;
    n := n + 1;
  end loop;
  perform public.mark_via_rpc();
  update public.mesas set config = jsonb_set(config, '{itemCategories}', (config -> 'itemCategories') || jsonb_build_array(jsonb_build_object('key', clave, 'name', nombre, 'kind', p_kind)))
   where id = p_mesa;
  return clave;
end $$;

-- ── Inventario: solo el máster entrega (objetivo 22) ─────────────────────────
alter table public.holdings add column charges integer check (charges is null or charges between 1 and 999);
drop policy holdings_owner_loose_insert on public.holdings;

-- El máster convierte un objeto escrito a mano en un ítem del glosario.
create or replace function public.convert_loose_holding(p_holding uuid, p_category text default 'otro') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  h public.holdings;
  tier text;
  nuevo uuid;
begin
  select * into h from public.holdings where id = p_holding for update;
  if h.id is null then perform public.fail('NOT_FOUND'); end if;
  perform public.require_master(h.mesa_id);
  if h.item_id is not null then perform public.fail('INVALID_STATE'); end if;
  select e ->> 'key' into tier from public.mesas m, jsonb_array_elements(m.config -> 'tiers') with ordinality x(e, o)
   where m.id = h.mesa_id order by o desc limit 1;
  insert into public.items (mesa_id, name, tier, description, weight, category)
  values (h.mesa_id, left(h.custom_name, 80), coalesce(tier, 'comun'), coalesce(h.custom_description, ''), coalesce(h.custom_weight, 0), coalesce(p_category, 'otro'))
  returning id into nuevo;
  perform public.mark_via_rpc();
  update public.holdings set item_id = nuevo, custom_name = null, custom_description = null, custom_weight = null where id = h.id;
  return nuevo;
end $$;

-- ── Resolver efectos con tiradas (lo usan los ítems y las habilidades) ───────
-- Cantidad: {fixed: n} o {dice: '2d4+2'}. Con dado físico se valida que el número esté en el
-- rango posible; con el dado virtual se tira en el servidor.
create or replace function app_meta.resolver_cantidad(c jsonb, dado int, virtual boolean) returns int
language plpgsql volatile set search_path = '' as $$
declare
  m text[];
  n int;
  caras int;
  mas int;
begin
  if c is null or jsonb_typeof(c) = 'null' then return null; end if;
  if c ? 'fixed' then return (c ->> 'fixed')::int; end if;
  m := regexp_match(replace(lower(coalesce(c ->> 'dice', '')), ' ', ''), '^(\d{1,2})?d(\d{1,4})([+-]\d{1,4})?$');
  if m is null then perform public.fail('DADO_INVALIDO'); end if;
  if virtual then return (app_meta.tirar_expresion(c ->> 'dice') ->> 'total')::int; end if;
  n := coalesce(m[1], '1')::int;
  caras := m[2]::int;
  mas := coalesce(m[3], '0')::int;
  if dado is null or dado < n + mas or dado > n * caras + mas then perform public.fail('TIRADA_FUERA_DE_RANGO'); end if;
  return dado;
end $$;

-- spec sin resolver + {amount?, turns?} con lo que salió → spec resuelto para aplicar_efecto.
create or replace function app_meta.resolver_efecto(spec jsonb, tirada jsonb, virtual boolean) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  tipo text := spec ->> 'type';
  t jsonb := coalesce(tirada, '{}'::jsonb);
begin
  if tipo in ('recover', 'damage') then
    return jsonb_build_object('type', tipo, 'resource', spec ->> 'resource',
      'amount', abs(app_meta.resolver_cantidad(spec -> 'amount', nullif(t ->> 'amount', '')::int, virtual)));
  elsif tipo = 'buff' then
    return jsonb_strip_nulls(jsonb_build_object('type', 'buff', 'target', spec ->> 'target',
      'amount', app_meta.resolver_cantidad(spec -> 'amount', nullif(t ->> 'amount', '')::int, virtual),
      'turns', greatest(1, app_meta.resolver_cantidad(spec -> 'turns', nullif(t ->> 'turns', '')::int, virtual)),
      'untilCombatEnd', spec -> 'untilCombatEnd'));
  elsif tipo = 'add_condition' then
    return jsonb_strip_nulls(jsonb_build_object('type', 'add_condition', 'condition', spec ->> 'condition',
      'turns', greatest(1, app_meta.resolver_cantidad(spec -> 'turns', nullif(t ->> 'turns', '')::int, virtual)),
      'untilCombatEnd', spec -> 'untilCombatEnd'));
  elsif tipo = 'remove_condition' then
    return spec;
  end if;
  perform public.fail('INVALID_INPUT');
end $$;

-- ── Usar un consumible ────────────────────────────────────────────────────────
create or replace function public.use_item(p_holding uuid, p_tiradas jsonb default '[]'::jsonb, p_virtual boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  h public.holdings;
  it public.items;
  tipo text;
  spec jsonb;
  resuelto jsonb;
  hechos jsonb := '[]'::jsonb;
  i int := 0;
  restantes int;
begin
  perform public.require_user();
  select * into h from public.holdings where id = p_holding for update;
  if h.id is null or h.item_id is null then perform public.fail('NOT_FOUND'); end if;
  if not (public.is_master(h.mesa_id) or (h.character_id is not null and public.can_play(h.character_id))) then
    perform public.fail('FORBIDDEN');
  end if;
  if public.mesa_cerrada(h.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  select * into it from public.items where id = h.item_id;
  select e ->> 'kind' into tipo from public.mesas m, jsonb_array_elements(m.config -> 'itemCategories') e
   where m.id = h.mesa_id and e ->> 'key' = it.category;
  if coalesce(tipo, '') <> 'consumible' then perform public.fail('NO_CONSUMIBLE'); end if;
  if h.location = 'equipado' then perform public.fail('INVALID_STATE'); end if;

  for spec in select x from jsonb_array_elements(it.on_use) x loop
    resuelto := app_meta.resolver_efecto(spec, coalesce(p_tiradas, '[]'::jsonb) -> i, coalesce(p_virtual, false));
    perform app_meta.aplicar_efecto(h.mesa_id, h.character_id, h.npc_id, resuelto, 'item', it.id, it.name);
    hechos := hechos || jsonb_build_array(resuelto);
    i := i + 1;
  end loop;

  perform public.mark_via_rpc();
  restantes := coalesce(h.charges, it.uses) - 1;
  if restantes > 0 then
    update public.holdings set charges = restantes where id = h.id;
  elsif h.quantity > 1 then
    update public.holdings set quantity = quantity - 1, charges = null where id = h.id;
  else
    delete from public.holdings where id = h.id;
  end if;
  if h.character_id is not null then
    perform public.emit_event(h.mesa_id, 'item_used', (select user_id from public.characters where id = h.character_id),
      jsonb_build_object('character_name', (select name from public.characters where id = h.character_id), 'item_name', it.name, 'efectos', hechos));
  end if;
  return hechos;
end $$;

-- Leer un documento: muestra su contenido y enseña sus habilidades (si el máster puso alguna).
create or replace function public.read_item(p_holding uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  h public.holdings;
  nuevas int := 0;
begin
  select * into h from public.holdings where id = p_holding;
  if h.id is null or h.item_id is null then perform public.fail('NOT_FOUND'); end if;
  if not (public.is_master(h.mesa_id) or (h.character_id is not null and public.can_play(h.character_id))) then
    perform public.fail('FORBIDDEN');
  end if;
  if h.character_id is null then return 0; end if;
  if public.mesa_cerrada(h.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  perform public.mark_via_rpc();
  insert into public.character_skills (mesa_id, character_id, skill_id, granted_by)
  select h.mesa_id, h.character_id, s.skill_id, auth.uid() from public.item_skills s
   where s.item_id = h.item_id
     and not exists (select 1 from public.character_skills c where c.character_id = h.character_id and c.skill_id = s.skill_id);
  get diagnostics nuevas = row_count;
  return nuevas;
end $$;

-- ── Dinero (decisión 8: varias denominaciones, guardado en la unidad mínima) ─
alter table public.characters add column money bigint not null default 0 check (money >= 0);
alter table public.npcs add column money bigint not null default 0 check (money >= 0);

create or replace function public.characters_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.buffs is distinct from old.buffs and not public.via_rpc() then perform public.fail('FORBIDDEN_FIELD'); end if;
  if new.money is distinct from old.money and not public.via_rpc() then perform public.fail('FORBIDDEN_FIELD'); end if;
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

create or replace function public.give_money(p_mesa uuid, p_targets jsonb, p_amount bigint, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  d record;
begin
  perform public.require_master(p_mesa);
  if p_amount is null or p_amount = 0 or abs(p_amount) > 1000000000000 then perform public.fail('INVALID_INPUT'); end if;
  if jsonb_typeof(p_targets) <> 'array' or jsonb_array_length(p_targets) = 0 then perform public.fail('INVALID_INPUT'); end if;
  perform public.mark_via_rpc();
  for r in select x from jsonb_array_elements(p_targets) x loop
    select * into d from public.recipient_of(p_mesa, r);
    if d.character_id is not null then
      update public.characters set money = money + p_amount where id = d.character_id and money + p_amount >= 0;
      if not found then perform public.fail('SIN_DINERO'); end if;
      perform public.emit_event(p_mesa, 'money', d.user_id,
        jsonb_build_object('character_name', d.nombre, 'amount', p_amount, 'reason', left(coalesce(p_reason, ''), 120)));
    else
      update public.npcs set money = money + p_amount where id = d.npc_id and money + p_amount >= 0;
      if not found then perform public.fail('SIN_DINERO'); end if;
    end if;
  end loop;
end $$;

-- ── Intercambios entre jugadores (objetivo 23) ────────────────────────────────
-- give: lo que da from_character; ask: lo que pide a to_character. Cada lado:
-- {money: n, items: [{holding_id, item_id, name, qty}]}. turn: a quién le toca responder.
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  mesa_id uuid not null references public.mesas (id) on delete cascade,
  from_character uuid not null references public.characters (id) on delete cascade,
  to_character uuid not null references public.characters (id) on delete cascade,
  status text not null default 'pendiente' check (status in ('pendiente', 'aceptado', 'rechazado', 'cancelado')),
  turn text not null default 'to' check (turn in ('from', 'to')),
  give jsonb not null default '{"money":0,"items":[]}'::jsonb,
  ask jsonb not null default '{"money":0,"items":[]}'::jsonb,
  history jsonb not null default '[]'::jsonb,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_character <> to_character)
);
create trigger trades_updated_at before update on public.trades for each row execute function public.set_updated_at();
create index trades_mesa on public.trades (mesa_id, status);
alter table public.trades enable row level security;
create policy trades_select on public.trades for select to authenticated using (
  public.is_master(mesa_id) or public.owns_character(from_character) or public.owns_character(to_character)
);
select app_meta.vigilar_tabla('trades');

-- Lo que otro personaje de la mesa puede intercambiar (sin lo equipado), para «lo que pides».
create or replace function public.trade_inventory(p_character uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  mesa uuid := (select mesa_id from public.characters where id = p_character and archived_at is null);
begin
  if mesa is null then perform public.fail('NOT_FOUND'); end if;
  if not (public.is_master(mesa) or exists (
    select 1 from public.characters c where c.mesa_id = mesa and c.user_id = auth.uid() and c.archived_at is null and c.status = 'approved'
  )) then perform public.fail('FORBIDDEN'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('holding_id', h.id, 'item_id', h.item_id, 'name', coalesce(i.name, h.custom_name), 'qty', h.quantity, 'image_path', i.image_path) order by coalesce(i.name, h.custom_name))
      from public.holdings h left join public.items i on i.id = h.item_id
     where h.character_id = p_character and h.location <> 'equipado'
  ), '[]'::jsonb);
end $$;

-- Normaliza un lado de la oferta: valida que las pilas sean del dueño, no estén equipadas y
-- alcancen, y guarda el nombre para mostrarlo al otro jugador.
create or replace function app_meta.lado_oferta(p_lado jsonb, p_character uuid, p_exigir_saldo boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  e jsonb;
  h public.holdings;
  items jsonb := '[]'::jsonb;
  dinero bigint := coalesce(nullif(p_lado ->> 'money', '')::bigint, 0);
  saldo bigint := (select money from public.characters where id = p_character);
begin
  if dinero < 0 then perform public.fail('INVALID_INPUT'); end if;
  if p_exigir_saldo and dinero > saldo then perform public.fail('SIN_DINERO'); end if;
  for e in select x from jsonb_array_elements(coalesce(p_lado -> 'items', '[]'::jsonb)) x loop
    select * into h from public.holdings where id = public.try_uuid(e ->> 'holding_id');
    if h.id is null or h.character_id is distinct from p_character then perform public.fail('NOT_FOUND'); end if;
    if h.location = 'equipado' then perform public.fail('DESEQUIPA_PRIMERO'); end if;
    if coalesce((e ->> 'qty')::int, 0) < 1 or (e ->> 'qty')::int > h.quantity then perform public.fail('SIN_CANTIDAD'); end if;
    items := items || jsonb_build_array(jsonb_build_object('holding_id', h.id, 'item_id', h.item_id, 'qty', (e ->> 'qty')::int,
      'name', coalesce((select name from public.items where id = h.item_id), h.custom_name)));
  end loop;
  return jsonb_build_object('money', dinero, 'items', items);
end $$;

create or replace function app_meta.avisar_trade(t public.trades, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  destino uuid := case when t.turn = 'to' then t.to_character else t.from_character end;
begin
  perform public.emit_event(t.mesa_id, p_kind, (select user_id from public.characters where id = destino),
    jsonb_build_object('trade_id', t.id,
      'from_name', (select name from public.characters where id = t.from_character),
      'to_name', (select name from public.characters where id = t.to_character)));
end $$;

create or replace function public.propose_trade(p_from uuid, p_to uuid, p_give jsonb, p_ask jsonb, p_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  mesa uuid := (select mesa_id from public.characters where id = p_from);
  t public.trades;
begin
  if mesa is null or not exists (select 1 from public.characters where id = p_from and user_id = auth.uid() and status = 'approved' and archived_at is null) then
    perform public.fail('FORBIDDEN');
  end if;
  if public.mesa_cerrada(mesa) then perform public.fail('MESA_CERRADA'); end if;
  if not exists (select 1 from public.characters where id = p_to and mesa_id = mesa and archived_at is null and status = 'approved') or p_to = p_from then
    perform public.fail('NOT_FOUND');
  end if;
  insert into public.trades (mesa_id, from_character, to_character, give, ask, note)
  -- Lo pedido se valida contra lo que el otro tiene ahora, pero su saldo se revisa al aceptar.
  values (mesa, p_from, p_to, app_meta.lado_oferta(p_give, p_from, true), app_meta.lado_oferta(p_ask, p_to, false), left(coalesce(p_note, ''), 300))
  returning * into t;
  if jsonb_array_length(t.give -> 'items') = 0 and (t.give ->> 'money')::bigint = 0
     and jsonb_array_length(t.ask -> 'items') = 0 and (t.ask ->> 'money')::bigint = 0 then
    perform public.fail('INVALID_INPUT');
  end if;
  perform app_meta.avisar_trade(t, 'trade_offer');
  return t.id;
end $$;

-- ¿Quién participa y a quién le toca? p_respondiendo: true = debe ser su turno.
create or replace function app_meta.trade_de(p_trade uuid, p_respondiendo boolean) returns public.trades
language plpgsql security definer set search_path = '' as $$
declare
  t public.trades;
  mio text;
begin
  select * into t from public.trades where id = p_trade for update;
  if t.id is null then perform public.fail('NOT_FOUND'); end if;
  if t.status <> 'pendiente' then perform public.fail('INVALID_STATE'); end if;
  -- Solo los dueños de los personajes negocian; el máster mira.
  mio := case when exists (select 1 from public.characters where id = t.to_character and user_id = auth.uid()) then 'to'
              when exists (select 1 from public.characters where id = t.from_character and user_id = auth.uid()) then 'from' end;
  if mio is null then perform public.fail('FORBIDDEN'); end if;
  if p_respondiendo and mio <> t.turn then perform public.fail('NO_ES_TU_TURNO'); end if;
  if not p_respondiendo and mio = t.turn then perform public.fail('NO_ES_TU_TURNO'); end if;
  if public.mesa_cerrada(t.mesa_id) then perform public.fail('MESA_CERRADA'); end if;
  return t;
end $$;

-- Contraoferta: reemplaza las dos listas (siempre «from da» y «to da») y pasa el turno.
create or replace function public.counter_trade(p_trade uuid, p_give jsonb, p_ask jsonb, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trades := app_meta.trade_de(p_trade, true);
begin
  update public.trades set
    history = history || jsonb_build_array(jsonb_build_object('by', case when t.turn = 'to' then 'from' else 'to' end, 'give', t.give, 'ask', t.ask, 'note', t.note, 'at', now())),
    give = app_meta.lado_oferta(p_give, t.from_character, t.turn = 'from'),
    ask = app_meta.lado_oferta(p_ask, t.to_character, t.turn = 'to'),
    note = left(coalesce(p_note, ''), 300),
    turn = case when t.turn = 'to' then 'from' else 'to' end
   where id = t.id returning * into t;
  perform app_meta.avisar_trade(t, 'trade_offer');
end $$;

create or replace function app_meta.mover_pila(p_holding uuid, p_qty int, p_destino uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.holdings;
begin
  select * into h from public.holdings where id = p_holding for update;
  if h.id is null or h.location = 'equipado' or p_qty > h.quantity then perform public.fail('SIN_CANTIDAD'); end if;
  if p_qty = h.quantity then
    -- Pasa la pila entera (con sus cargas): se junta con la del otro si es el mismo ítem sin usar.
    if h.item_id is not null and h.charges is null and exists (
      select 1 from public.holdings x where x.character_id = p_destino and x.item_id = h.item_id and x.location = 'inventario' and x.charges is null
    ) then
      update public.holdings set quantity = quantity + p_qty
       where id = (select id from public.holdings x where x.character_id = p_destino and x.item_id = h.item_id and x.location = 'inventario' and x.charges is null limit 1);
      delete from public.holdings where id = h.id;
    else
      update public.holdings set character_id = p_destino, location = 'inventario', slot = null where id = h.id;
    end if;
  else
    update public.holdings set quantity = quantity - p_qty where id = h.id;
    update public.holdings set quantity = quantity + p_qty
     where id = (select id from public.holdings x where x.character_id = p_destino and x.item_id is not distinct from h.item_id
                   and h.item_id is not null and x.location = 'inventario' and x.charges is null limit 1);
    if not found then
      insert into public.holdings (mesa_id, character_id, item_id, custom_name, custom_description, custom_weight, quantity, location)
      values (h.mesa_id, p_destino, h.item_id, h.custom_name, h.custom_description, h.custom_weight, p_qty, 'inventario');
    end if;
  end if;
end $$;

-- Aceptar: todo se mueve en una sola transacción, revisando antes que los dos sigan teniendo
-- lo ofrecido y el dinero. Si algo cambió, falla y nada se mueve.
create or replace function public.accept_trade(p_trade uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trades := app_meta.trade_de(p_trade, true);
  e jsonb;
begin
  perform app_meta.lado_oferta(t.give, t.from_character, true);
  perform app_meta.lado_oferta(t.ask, t.to_character, true);
  perform public.mark_via_rpc();
  for e in select x from jsonb_array_elements(t.give -> 'items') x loop
    perform app_meta.mover_pila((e ->> 'holding_id')::uuid, (e ->> 'qty')::int, t.to_character);
  end loop;
  for e in select x from jsonb_array_elements(t.ask -> 'items') x loop
    perform app_meta.mover_pila((e ->> 'holding_id')::uuid, (e ->> 'qty')::int, t.from_character);
  end loop;
  update public.characters set money = money - (t.give ->> 'money')::bigint + (t.ask ->> 'money')::bigint where id = t.from_character;
  update public.characters set money = money + (t.give ->> 'money')::bigint - (t.ask ->> 'money')::bigint where id = t.to_character;
  update public.trades set status = 'aceptado' where id = t.id returning * into t;
  -- Aviso a quien hizo la última oferta.
  t.turn := case when t.turn = 'to' then 'from' else 'to' end;
  perform app_meta.avisar_trade(t, 'trade_done');
end $$;

create or replace function public.reject_trade(p_trade uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trades := app_meta.trade_de(p_trade, true);
begin
  update public.trades set status = 'rechazado' where id = t.id returning * into t;
  t.turn := case when t.turn = 'to' then 'from' else 'to' end;
  perform app_meta.avisar_trade(t, 'trade_rejected');
end $$;

-- Mientras nadie acepte, quien hizo la última oferta puede cancelarla.
create or replace function public.cancel_trade(p_trade uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trades := app_meta.trade_de(p_trade, false);
begin
  update public.trades set status = 'cancelado' where id = t.id;
end $$;
