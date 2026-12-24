-- Fase 3 · Configuración v2 (objetivos 10–16): abreviaturas en secundarias, paleta con nombre,
-- logo de ranura, categorías de ítems, estados alterados y moneda en varias denominaciones.
-- Espejo de migrarConfig() en src/domain/rules/config.ts. Las mesas y plantillas existentes se
-- pasan solas a la versión 2: nadie tiene que rehacerlas.

create or replace function app_meta.abreviar(p text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(upper(left(regexp_replace(
    translate(coalesce(p, ''), 'áéíóúÁÉÍÓÚñÑüÜàèìòùÀÈÌÒÙâêîôûÂÊÎÔÛ', 'aeiouAEIOUnNuUaeiouAEIOUaeiouAEIOU'),
    '[^A-Za-z0-9]', '', 'g'), 3)), ''), 'EST')
$$;

create or replace function app_meta.estado(k text, n text, d text, color text, recurso text, cantidad int)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('key', k, 'name', n, 'description', d, 'color', color)
    || case when recurso is not null and cantidad is not null
         then jsonb_build_object('perTurn', jsonb_build_object('resource', recurso, 'amount', cantidad))
         else '{}'::jsonb end
$$;

create or replace function app_meta.config_v2(c jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  paleta jsonb := '[{"key":"rojo","name":"Rojo","hex":"#ef6f6a"},{"key":"azul","name":"Azul","hex":"#5fa8f0"},
    {"key":"verde","name":"Verde","hex":"#5cc9a7"},{"key":"amarillo","name":"Amarillo","hex":"#e6b450"},
    {"key":"morado","name":"Morado","hex":"#c08cf0"}]';
  categorias jsonb := '[{"key":"arma","name":"Arma","kind":"equipable"},{"key":"armadura","name":"Armadura","kind":"equipable"},
    {"key":"escudo","name":"Escudo","kind":"equipable"},{"key":"ropa","name":"Ropa","kind":"equipable"},
    {"key":"accesorio","name":"Accesorio","kind":"equipable"},{"key":"pocion","name":"Poción","kind":"consumible"},
    {"key":"pergamino","name":"Pergamino","kind":"consumible"},{"key":"libro","name":"Libro","kind":"documento"},
    {"key":"grimorio","name":"Grimorio","kind":"documento"},{"key":"mapa","name":"Mapa","kind":"documento"},
    {"key":"herramienta","name":"Herramienta","kind":"comun"},{"key":"municion","name":"Munición","kind":"consumible"},
    {"key":"comida","name":"Comida y bebida","kind":"consumible"},{"key":"material","name":"Material","kind":"comun"},
    {"key":"llave","name":"Llave","kind":"comun"},{"key":"objeto_magico","name":"Objeto mágico","kind":"equipable"},
    {"key":"tesoro","name":"Tesoro","kind":"comun"},{"key":"otro","name":"Otro","kind":"comun"}]';
  monedas jsonb := '[{"key":"oro","name":"Oro","abbr":"o","value":100},{"key":"plata","name":"Plata","abbr":"p","value":10},
    {"key":"cobre","name":"Cobre","abbr":"c","value":1}]';
  recursos jsonb := '[]';
  mapa jsonb := '{}';
  r jsonb;
  t jsonb;
  k text;
  par jsonb;
  color text;
  clave text;
  n int;
  vida text;
begin
  if c is null or c ->> 'version' is distinct from '1' then return c; end if;
  if jsonb_typeof(c -> 'palette') = 'array' then paleta := c -> 'palette'; end if;

  for r in select x from jsonb_array_elements(coalesce(c -> 'resources', '[]')) x loop
    color := case r ->> 'color' when 'vida' then 'rojo' when 'mana' then 'azul' when 'cordura' then 'morado'
                                when 'otro' then 'lima' else r ->> 'color' end;
    if color = 'lima' and not exists (select 1 from jsonb_array_elements(paleta) p where p ->> 'key' = 'lima') then
      paleta := paleta || '[{"key":"lima","name":"Lima","hex":"#a8cf5a"}]';
    end if;
    recursos := recursos || jsonb_build_array(r || jsonb_build_object('color', color));
  end loop;

  for t in select x from jsonb_array_elements(coalesce(c -> 'tiers', '[]')) x loop
    if not exists (select 1 from jsonb_array_elements(paleta) p where lower(p ->> 'hex') = lower(t ->> 'color')) then
      clave := 'tier_' || (t ->> 'key');
      n := 2;
      while exists (select 1 from jsonb_array_elements(paleta) p where p ->> 'key' = clave) loop
        clave := 'tier_' || (t ->> 'key') || '_' || n;
        n := n + 1;
      end loop;
      paleta := paleta || jsonb_build_array(jsonb_build_object('key', clave, 'name', left(t ->> 'name', 40), 'hex', lower(t ->> 'color')));
    end if;
  end loop;

  if coalesce((c -> 'secondaryStats' ->> 'enabled')::boolean, false) then
    for k, par in select key, value from jsonb_each(c -> 'secondaryStats' -> 'map') loop
      mapa := mapa || jsonb_build_object(k, (
        select jsonb_agg(case when s ? 'abbr' then s else s || jsonb_build_object('abbr', app_meta.abreviar(s ->> 'name')) end order by o)
          from jsonb_array_elements(par) with ordinality x(s, o)));
    end loop;
    c := jsonb_set(c, '{secondaryStats,map}', mapa);
  end if;

  select x ->> 'key' into vida from jsonb_array_elements(recursos) with ordinality e(x, o)
   where x ->> 'key' = 'vida' or x ->> 'color' = 'rojo' order by o limit 1;

  return c || jsonb_build_object(
    'version', 2,
    'palette', paleta,
    'resources', recursos,
    'itemCategories', coalesce(c -> 'itemCategories', categorias),
    'currency', coalesce(c -> 'currency', monedas),
    'conditions', coalesce(c -> 'conditions', jsonb_build_array(
      app_meta.estado('envenenado', 'Envenenado', 'Pierde vida al empezar cada uno de sus turnos.', '#7cc36b', vida, -2),
      app_meta.estado('aturdido', 'Aturdido', 'No puede actuar en su turno.', '#e6b450', null, null),
      app_meta.estado('cegado', 'Cegado', 'No ve: falla lo que dependa de la vista.', '#9a948f', null, null),
      app_meta.estado('asustado', 'Asustado', 'No puede acercarse a lo que lo asusta.', '#c08cf0', null, null),
      app_meta.estado('paralizado', 'Paralizado', 'No puede moverse ni actuar.', '#62c6dc', null, null),
      app_meta.estado('dormido', 'Dormido', 'Inconsciente hasta que lo despierten o reciba daño.', '#6fb3f2', null, null),
      app_meta.estado('sangrando', 'Sangrando', 'Pierde vida al empezar cada uno de sus turnos.', '#ef6f6a', vida, -1),
      app_meta.estado('quemado', 'Quemado', 'Pierde vida al empezar cada uno de sus turnos.', '#f08a5d', vida, -2),
      app_meta.estado('congelado', 'Congelado', 'Se mueve a la mitad y no puede reaccionar.', '#98c9f6', null, null),
      app_meta.estado('encantado', 'Encantado', 'Trata a quien lo encantó como a un aliado.', '#f07fa8', null, null)))
  );
end $$;

-- Validación mínima de la v2 (el Zod del cliente es la validación completa).
create or replace function public.validate_config(p jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare
  claves text[];
  k text;
begin
  begin
    if not coalesce(p ->> 'version' = '2', false) then raise exception 'version'; end if;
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
    if not coalesce(jsonb_array_length(p -> 'palette') >= 1 and jsonb_array_length(p -> 'itemCategories') >= 1
       and jsonb_typeof(p -> 'conditions') = 'array', false) then raise exception 'v2'; end if;
    -- Moneda: al menos una denominación, todas positivas y una que vale 1 (la unidad del saldo).
    if not coalesce(jsonb_array_length(p -> 'currency') between 1 and 8
       and not exists (select 1 from jsonb_array_elements(p -> 'currency') m where coalesce((m ->> 'value')::bigint, 0) < 1)
       and exists (select 1 from jsonb_array_elements(p -> 'currency') m where (m ->> 'value')::bigint = 1), false) then
      raise exception 'currency';
    end if;
  exception when others then
    perform public.fail('CONFIG_INVALID');
  end;
end $$;

-- Pasar lo guardado a v2 sin disparar las guardas ni dejar 1 cambio por mesa en el historial.
alter table public.mesas disable trigger user;
update public.mesas set config = app_meta.config_v2(config) where config ->> 'version' = '1';
alter table public.mesas enable trigger user;

alter table public.templates disable trigger user;
update public.templates set config = app_meta.config_v2(config), config_version = 2 where config ->> 'version' = '1';
alter table public.templates alter column config_version set default 2;
alter table public.templates enable trigger user;
