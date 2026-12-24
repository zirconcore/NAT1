-- Tiempo real (spec de migración §2): cada cambio en una tabla del juego avisa por NOTIFY.
-- La API escucha el canal grimorio_cambios y reenvía el aviso solo a los miembros de la mesa
-- afectada y a la persona afectada. El aviso no lleva datos: quien lo recibe vuelve a consultar
-- con sus propios permisos.

create or replace function app_meta.avisar_cambio() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fila jsonb := to_jsonb(coalesce(new, old));
  mesa uuid;
  persona uuid;
begin
  mesa := case when tg_table_name = 'mesas' then (fila ->> 'id')::uuid else (fila ->> 'mesa_id')::uuid end;
  if mesa is null and fila ? 'item_id' then
    select i.mesa_id into mesa from public.items i where i.id = (fila ->> 'item_id')::uuid;
  end if;
  if mesa is null and fila ? 'mission_id' then
    select m.mesa_id into mesa from public.missions m where m.id = (fila ->> 'mission_id')::uuid;
  end if;
  if mesa is null and fila ? 'character_id' then
    select c.mesa_id into mesa from public.characters c where c.id = (fila ->> 'character_id')::uuid;
  end if;
  persona := coalesce(
    fila ->> 'user_id', fila ->> 'recipient_id', fila ->> 'invited_user_id', fila ->> 'owner_id',
    case when tg_table_name = 'profiles' then fila ->> 'id' end
  )::uuid;
  perform pg_notify('grimorio_cambios', json_build_object(
    'table', tg_table_name, 'type', tg_op, 'id', fila ->> 'id', 'mesa', mesa, 'user', persona
  )::text);
  return null;
end $$;

-- Conecta el aviso a toda tabla de public que aún no lo tenga. La API la llama después de cada
-- migración, así las tablas nuevas quedan conectadas sin acordarse de hacerlo a mano.
create or replace function app_meta.conectar_avisos() returns void
language plpgsql set search_path = '' as $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'mfa_recovery_codes'
       and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'avisar_cambio')
  loop
    execute format(
      'create trigger avisar_cambio after insert or update or delete on public.%I for each row execute function app_meta.avisar_cambio()',
      t.relname
    );
  end loop;
end $$;

select app_meta.conectar_avisos();
