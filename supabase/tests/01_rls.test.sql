-- Pruebas de Row Level Security y privilegios. Se ejecutan con supabase/local/reset.sh.
-- Cada aserción lanza una excepción si falla; el script se detiene en el primer error.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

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

-- ---------------------------------------------------------------------------
-- Datos de prueba (como superusuario)
-- ---------------------------------------------------------------------------
begin;
select set_config('retofit.internal', 'on', true);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-00000000000b', 'beto@test.local', '{"full_name":"Beto"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carla@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000000d', 'dario@test.local', '{"locale":"en"}');

insert into public.challenges (id, owner_id, name, start_date, end_date, timezone, status)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Reto de prueba',
        current_date - 10, current_date + 50, 'America/Mexico_City', 'active');

insert into public.challenge_invitations (challenge_id, code, created_by)
values ('10000000-0000-0000-0000-000000000001', 'ABCD2345', '00000000-0000-0000-0000-00000000000a');

insert into public.challenge_members (id, challenge_id, user_id, role, share_weight, share_weight_with_admin) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'admin', false, false),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'participant', false, false),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'participant', true, false);

insert into public.participant_goals (member_id, start_weight_kg, target_weight_kg, start_date, target_date, locked_at) values
  ('20000000-0000-0000-0000-00000000000b', 95, 88, current_date - 10, current_date + 50, now()),
  ('20000000-0000-0000-0000-00000000000c', 80, 74, current_date - 10, current_date + 50, now());

insert into public.weight_records (id, member_id, weight_kg, recorded_at, created_at) values
  ('30000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-00000000000b', 94, now() - interval '3 days', now() - interval '3 days'),
  ('30000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-00000000000c', 79, now() - interval '1 day', now() - interval '1 day');
commit;

-- Perfiles creados por el trigger de alta
select tests.assert_eq((select count(*) from public.profiles), 4, 'trigger crea un perfil por usuario');
select tests.assert_eq((select count(*) from public.profiles where display_name = 'carla'), 1, 'nombre por defecto desde el correo');
select tests.assert_eq((select count(*) from public.profiles where locale = 'en'), 1, 'idioma desde metadatos');

-- ---------------------------------------------------------------------------
-- anon no ve nada
-- ---------------------------------------------------------------------------
begin;
select tests.act_as(null);
select tests.assert_fails('select * from public.profiles', 'anon no puede leer perfiles');
rollback;
begin;
select tests.act_as(null);
select tests.assert_fails('select * from public.weight_records', 'anon no puede leer registros de peso');
rollback;

-- ---------------------------------------------------------------------------
-- Privacidad del peso
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_eq((select count(*) from public.weight_records where member_id = '20000000-0000-0000-0000-00000000000b'), 1, 'Beto ve su propio peso');
select tests.assert_eq((select count(*) from public.weight_records where member_id = '20000000-0000-0000-0000-00000000000c'), 1, 'Beto ve el peso de Carla porque ella lo comparte');
select tests.assert_eq((select count(*) from public.profiles), 1, 'Beto solo ve su propio perfil completo');
select tests.assert_eq((select count(*) from public.public_profiles), 3, 'Beto ve nombre y avatar de su grupo, no del extraño');
rollback;

begin;
select tests.act_as('00000000-0000-0000-0000-00000000000c');
select tests.assert_eq((select count(*) from public.weight_records where member_id = '20000000-0000-0000-0000-00000000000b'), 0, 'Carla NO ve el peso privado de Beto');
select tests.assert_eq((select count(*) from public.participant_goals where member_id = '20000000-0000-0000-0000-00000000000b'), 0, 'Carla NO ve el objetivo privado de Beto');
rollback;

begin;
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select tests.assert_eq((select count(*) from public.weight_records where member_id = '20000000-0000-0000-0000-00000000000b'), 0, 'El admin NO ve el peso de Beto sin autorización');
select tests.assert_eq((select count(*) from public.challenge_invitations), 1, 'El admin ve el código de invitación');
rollback;

begin;
select tests.act_as('00000000-0000-0000-0000-00000000000d');
select tests.assert_eq((select count(*) from public.challenges), 0, 'Un extraño no ve el reto');
select tests.assert_eq((select count(*) from public.challenge_members), 0, 'Un extraño no ve participantes');
select tests.assert_eq((select count(*) from public.weight_records), 0, 'Un extraño no ve pesos, aunque estén compartidos');
rollback;

-- Autorización explícita al admin
update public.challenge_members set share_weight_with_admin = true where id = '20000000-0000-0000-0000-00000000000b';
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select tests.assert_eq((select count(*) from public.weight_records where member_id = '20000000-0000-0000-0000-00000000000b'), 1, 'El admin ve el peso de Beto cuando él lo autoriza');
rollback;
update public.challenge_members set share_weight_with_admin = false where id = '20000000-0000-0000-0000-00000000000b';

-- ---------------------------------------------------------------------------
-- Nadie manipula puntos, ranking, invitaciones ni roles desde el cliente
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_eq((select count(*) from public.challenge_invitations), 0, 'Un participante no ve el código de invitación');
select tests.assert_fails($q$insert into public.points_transactions (member_id, reason, points, local_day) values ('20000000-0000-0000-0000-00000000000b', 'manual', 1000, current_date)$q$, 'no puede insertarse puntos');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$update public.challenge_members set total_points = 9999 where id = '20000000-0000-0000-0000-00000000000b'$q$, 'no puede cambiar sus puntos totales');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$update public.challenge_members set role = 'admin' where id = '20000000-0000-0000-0000-00000000000b'$q$, 'no puede hacerse admin');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$insert into public.reward_assignments (reward_id, member_id) values (gen_random_uuid(), '20000000-0000-0000-0000-00000000000b')$q$, 'no puede asignarse recompensas');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$update public.profiles set is_superadmin = true where id = auth.uid()$q$, 'no puede hacerse superadmin');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select tests.assert_fails($q$update public.challenges set status = 'finished' where id = '10000000-0000-0000-0000-000000000001'$q$, 'el admin no cambia el estado directamente');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select tests.assert_fails($q$update public.challenges set points_config = '{"weightLog":1000}' where id = '10000000-0000-0000-0000-000000000001'$q$, 'el admin no cambia los puntos de un reto ya iniciado');
rollback;

begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
update public.challenges set name = 'Hackeado' where id = '10000000-0000-0000-0000-000000000001';
rollback;
select tests.assert_eq((select count(*) from public.challenges where name = 'Hackeado'), 0, 'un participante no edita el reto');

begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
update public.challenge_members set share_weight = true where id = '20000000-0000-0000-0000-00000000000b';
select tests.assert_eq((select count(*) from public.challenge_members where id = '20000000-0000-0000-0000-00000000000b' and share_weight), 1, 'el participante decide su privacidad');
rollback;

-- ---------------------------------------------------------------------------
-- Registros de peso
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg) values ('20000000-0000-0000-0000-00000000000c', 50)$q$, 'no puede registrar peso por otro');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg, recorded_at) values ('20000000-0000-0000-0000-00000000000b', 93, now() + interval '1 day')$q$, 'no acepta registros en el futuro');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg) values ('20000000-0000-0000-0000-00000000000b', 5)$q$, 'rechaza pesos fuera de rango');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
insert into public.weight_records (member_id, weight_kg)
values ('20000000-0000-0000-0000-00000000000b', 93.4);
select tests.assert_eq((select count(*) from public.weight_records where weight_kg = 93.4 and local_day = (now() at time zone 'America/Mexico_City')::date), 1, 'calcula el día local en la zona del reto');
rollback;

-- Ventana de 48 h: el registro de Beto tiene 3 días
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
update public.weight_records set weight_kg = 80 where id = '30000000-0000-0000-0000-0000000000b1';
rollback;
select tests.assert_eq((select count(*) from public.weight_records where id = '30000000-0000-0000-0000-0000000000b1' and weight_kg = 94), 1, 'no edita registros de más de 48 h');

-- Edición dentro de 48 h queda auditada
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000c');
update public.weight_records set weight_kg = 78.5 where id = '30000000-0000-0000-0000-0000000000c1';
select tests.assert_eq((select count(*) from public.audit_logs where record_id = '30000000-0000-0000-0000-0000000000c1'), 1, 'la edición queda en audit_logs');
rollback;

-- Objetivo bloqueado tras el inicio
begin;
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select tests.assert_fails($q$update public.participant_goals set target_weight_kg = 70 where member_id = '20000000-0000-0000-0000-00000000000b'$q$, 'no cambia un objetivo bloqueado');
rollback;

-- ---------------------------------------------------------------------------
-- Restricciones de integridad
-- ---------------------------------------------------------------------------
select tests.assert_fails($q$insert into public.challenges (name, start_date, end_date, timezone) values ('Malo', current_date, current_date - 1, 'UTC')$q$, 'fecha fin posterior al inicio');
select tests.assert_fails($q$insert into public.challenges (name, start_date, end_date, timezone) values ('Malo', current_date, current_date + 1, 'Marte/Olympus')$q$, 'zona horaria válida');
select tests.assert_fails($q$insert into public.participant_goals (member_id, start_weight_kg, target_weight_kg, start_date, target_date) values ('20000000-0000-0000-0000-00000000000a', 80, 85, current_date, current_date + 30)$q$, 'objetivo menor al peso inicial');
select tests.assert_fails($q$insert into public.challenge_invitations (challenge_id, code) values ('10000000-0000-0000-0000-000000000001', 'ABCD0OI1')$q$, 'código sin caracteres ambiguos');

begin;
select set_config('retofit.internal', 'on', true);
insert into public.points_transactions (member_id, reason, points, local_day) values ('20000000-0000-0000-0000-00000000000b', 'weight_log', 10, current_date);
select tests.assert_fails($q$insert into public.points_transactions (member_id, reason, points, local_day) values ('20000000-0000-0000-0000-00000000000b', 'weight_log', 10, current_date)$q$, 'puntos por registro solo una vez al día');
rollback;

select tests.assert_eq((select count(*) from (select public.generate_invite_code() c from generate_series(1, 200)) x where c ~ '^[A-HJ-NP-Z2-9]{8}$'), 200, 'códigos de invitación válidos');

-- Limpieza
delete from public.challenges where id = '10000000-0000-0000-0000-000000000001';
delete from auth.users where email like '%@test.local';
drop schema tests cascade;
