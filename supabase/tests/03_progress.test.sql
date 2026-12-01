-- Pruebas de objetivo personal y registros de peso (fase 3).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a3', 'ana3@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'beto3@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'carla3@test.local', '{"display_name":"Carla"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

-- Ana crea un reto que empieza mañana; Beto se une.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a3');
insert into ctx values ('c', public.create_challenge('Reto progreso', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 61, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select * from public.join_challenge((select v from ctx where k = 'code'));
commit;

-- Objetivo antes de iniciar: editable
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 90, 80);
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 92.5, 82);
select tests.assert_eq((select count(*) from public.participant_goals g join public.challenge_members m on m.id = g.member_id
  where m.user_id = auth.uid() and g.start_weight_kg = 92.5 and g.locked_at is null
    and g.start_date = (select start_date from public.challenges where id = (select v::uuid from ctx where k = 'c'))), 1,
  'antes de iniciar el objetivo se puede corregir y empieza el día de inicio');
select tests.assert_eq(((public.get_my_progress((select v::uuid from ctx where k = 'c')) -> 'goal' ->> 'targetWeightKg')::numeric = 82)::int, 1,
  'get_my_progress devuelve el objetivo');
commit;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$select public.set_my_goal((select v::uuid from ctx where k = 'c'), 80, 85)$q$, 'el objetivo debe ser menor al peso inicial');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$select public.set_my_goal((select v::uuid from ctx where k = 'c'), 900, 85)$q$, 'peso fuera de rango');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$update public.participant_goals set target_weight_kg = 60$q$, 'no se edita el objetivo directamente');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c3');
select tests.assert_fails($q$select public.set_my_goal((select v::uuid from ctx where k = 'c'), 90, 80)$q$, 'quien no participa no fija objetivo');
rollback;

-- No se registra peso en un reto que no ha iniciado
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg) select id, 91 from public.challenge_members where user_id = auth.uid()$q$,
  'no se registra peso antes de iniciar el reto');
rollback;

-- El reto inicia (simulado): el objetivo queda bloqueado
update public.challenges set start_date = start_date - 1 where id = (select v::uuid from ctx where k = 'c');
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select tests.assert_eq((select count(*) from public.participant_goals g join public.challenge_members m on m.id = g.member_id
  where m.user_id = '00000000-0000-0000-0000-0000000000b3' and g.locked_at is not null), 1, 'al iniciar el reto el objetivo se bloquea');

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$select public.set_my_goal((select v::uuid from ctx where k = 'c'), 95, 80)$q$, 'un objetivo bloqueado no se cambia');
rollback;

-- Admin desbloquea; Beto corrige; vuelve a quedar bloqueado
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$select public.unlock_goal((select id from public.challenge_members where user_id = auth.uid()))$q$, 'un participante no desbloquea objetivos');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a3');
select public.unlock_goal((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b3'));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 93, 83);
select tests.assert_eq((select count(*) from public.participant_goals g join public.challenge_members m on m.id = g.member_id
  where m.user_id = auth.uid() and g.start_weight_kg = 93 and g.locked_at is not null), 1, 'tras desbloquear se corrige una vez y se vuelve a bloquear');
commit;
select tests.assert_eq((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b3' and type = 'goal_unlocked'), 1,
  'el participante recibe aviso del desbloqueo');
select tests.assert_eq((select count(*) from public.audit_logs where table_name = 'participant_goals'
  and subject_user_id = '00000000-0000-0000-0000-0000000000b3'), 4, 'cada cambio del objetivo queda en auditoría (corrección, bloqueo, desbloqueo, corrección)');

-- Registros de peso
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
insert into public.weight_records (member_id, weight_kg, recorded_at, note)
  select id, 92.4, now() - interval '1 day', 'en ayunas' from public.challenge_members where user_id = auth.uid();
insert into public.weight_records (member_id, weight_kg)
  select id, 91.8 from public.challenge_members where user_id = auth.uid();
select tests.assert_eq(jsonb_array_length(public.get_my_progress((select v::uuid from ctx where k = 'c')) -> 'records'), 2, 'get_my_progress devuelve mis registros');
select tests.assert_eq((select count(*) from public.weight_records where local_day = (now() at time zone 'UTC')::date), 1, 'el día local se calcula en la zona del reto');
update public.weight_records set weight_kg = 91.6 where weight_kg = 91.8;
select tests.assert_eq((select count(*) from public.weight_records where weight_kg = 91.6), 1, 'se corrige un registro reciente');
commit;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg, recorded_at) select id, 91, now() - interval '9 days' from public.challenge_members where user_id = auth.uid()$q$,
  'no se registran pesos de hace más de 7 días');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg, recorded_at) select id, 91, now() + interval '1 day' from public.challenge_members where user_id = auth.uid()$q$,
  'no se registran pesos en el futuro');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a3');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg) select id, 70 from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b3'$q$,
  'nadie registra peso por otro participante');
select tests.assert_eq((select count(*) from public.weight_records), 0, 'el admin no ve los pesos sin autorización');
rollback;

-- Registros viejos (más de 48 h) ya no se editan
update public.weight_records set created_at = now() - interval '3 days' where weight_kg = 92.4;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
update public.weight_records set weight_kg = 80 where weight_kg = 92.4;
select tests.assert_eq((select count(*) from public.weight_records where weight_kg = 80), 0, 'un registro de más de 48 h no se edita');
select tests.assert_eq((select count(*) from jsonb_array_elements(public.get_my_progress((select v::uuid from ctx where k = 'c')) -> 'records') r
  where (r ->> 'editable')::boolean), 1, 'get_my_progress indica qué registros se pueden editar');
-- Borrado lógico
update public.weight_records set deleted_at = now() where weight_kg = 91.6;
select tests.assert_eq(jsonb_array_length(public.get_my_progress((select v::uuid from ctx where k = 'c')) -> 'records'), 1, 'un registro borrado ya no aparece');
commit;

-- Compartir peso con el admin
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b3');
update public.challenge_members set share_weight_with_admin = true where user_id = auth.uid();
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a3');
select tests.assert_eq((select count(*) from public.weight_records where deleted_at is null), 1, 'con autorización el admin ve los pesos');
commit;

-- Quien se une con el reto en curso: objetivo desde hoy y bloqueado al guardarlo
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c3');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 70, 65);
select tests.assert_eq((select count(*) from public.participant_goals g join public.challenge_members m on m.id = g.member_id
  where m.user_id = auth.uid() and g.locked_at is not null and g.start_date = public.challenge_today('UTC')), 1,
  'un participante tardío fija su objetivo desde hoy y queda bloqueado');
commit;

-- Limpieza
delete from public.challenges where owner_id in (select id from auth.users where email like '%3@test.local');
delete from auth.users where email like '%3@test.local';
drop schema tests cascade;
