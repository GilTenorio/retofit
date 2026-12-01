-- Funciones auxiliares compartidas por las pruebas SQL (se incluyen con \ir).
create schema if not exists tests;
grant usage on schema tests to authenticated, anon;

create or replace function tests.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claim.role', case when p_user is null then 'anon' else 'authenticated' end, true);
  if p_user is null then set local role anon; else set local role authenticated; end if;
end $$;

create or replace function tests.assert_eq(actual bigint, expected bigint, label text) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FALLÓ: % (esperado %, obtenido %)', label, expected, actual;
  end if;
  raise notice 'ok: %', label;
end $$;

create or replace function tests.assert_fails(p_sql text, label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok: % (%)', label, sqlerrm;
    return;
  end;
  raise exception 'FALLÓ: % (se esperaba un error)', label;
end $$;

grant execute on all functions in schema tests to authenticated, anon;

