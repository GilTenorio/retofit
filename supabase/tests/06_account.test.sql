-- Pruebas de exportar datos y de eliminar la cuenta (fase 6).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'ana6@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'beto6@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'carla6@test.local', '{"display_name":"Carla"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

-- Ana crea dos retos: uno con Beto y Carla, otro donde está sola. Beto también crea uno donde está solo.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a6');
insert into ctx values ('grupo', public.create_challenge('Reto grupo', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('sola', public.create_challenge('Reto sola', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'grupo')));
select public.set_my_goal((select v::uuid from ctx where k = 'grupo'), 80, 70);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b6');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'grupo'), 100, 90);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c6');
select * from public.join_challenge((select v from ctx where k = 'code'));
commit;

-- El reto de grupo empieza (simulado) y Ana y Beto registran peso.
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 3 where id = (select v::uuid from ctx where k = 'grupo');
update public.challenge_members set joined_at = now() - interval '5 days' where challenge_id = (select v::uuid from ctx where k = 'grupo');
-- Beto se unió antes que Carla.
update public.challenge_members set joined_at = now() - interval '6 days'
 where challenge_id = (select v::uuid from ctx where k = 'grupo') and user_id = '00000000-0000-0000-0000-0000000000b6';
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'grupo'));
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, w, now() - make_interval(days => d)
  from public.challenge_members m, (values (2, 79.0), (1, 78.4)) v(d, w)
 where m.user_id in ('00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-0000000000b6')
   and m.challenge_id = (select v::uuid from ctx where k = 'grupo');
select set_config('retofit.internal', 'off', false);

-- Exportar: solo lo mío.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a6');
create temporary table ana_export on commit drop as select public.export_my_data() as j;
select tests.assert_eq((select (j #>> '{account,email}' = 'ana6@test.local')::int from ana_export), 1, 'la exportación trae mi cuenta');
select tests.assert_eq((select jsonb_array_length(j -> 'challenges') from ana_export), 2, 'trae mis dos retos');
select tests.assert_eq((select sum(jsonb_array_length(c -> 'weightRecords')) from ana_export, jsonb_array_elements(j -> 'challenges') c), 2,
  'trae solo mis registros de peso');
select tests.assert_eq((select (position('beto6' in j::text) = 0 and position('100.00' in j::text) = 0)::int from ana_export), 1,
  'no trae datos de otros participantes');
select tests.assert_eq((select ((j -> 'profile') ? 'is_superadmin')::int from ana_export), 0, 'no expone banderas internas');
select tests.assert_eq((select (jsonb_array_length(j -> 'achievements') >= 1)::int from ana_export), 1, 'trae mis insignias');
commit;
begin;
select tests.act_as(null);
select tests.assert_fails('select public.export_my_data()', 'sin sesión no se exporta');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a6');
select tests.assert_fails($q$select public.prepare_account_deletion(auth.uid())$q$, 'el cliente no prepara eliminaciones');
commit;

-- Eliminar la cuenta de Ana (como la Edge Function: llave de servicio).
select tests.assert_eq((select (public.prepare_account_deletion('00000000-0000-0000-0000-0000000000a6') = '{"cancelled": 1, "handedOver": 1}'::jsonb)::int), 1,
  'pasa un reto y cancela el que quedaría vacío');
select tests.assert_eq((select count(*) from public.challenge_members m join public.challenges c on c.id = m.challenge_id
  where c.id = (select v::uuid from ctx where k = 'grupo') and m.user_id = '00000000-0000-0000-0000-0000000000b6' and m.role = 'admin'), 1,
  'el participante más antiguo pasa a ser admin');
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'grupo')
  and owner_id = '00000000-0000-0000-0000-0000000000b6'), 1, 'y también dueño del reto');
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'sola') and status = 'cancelled'), 1,
  'el reto donde estaba sola se cancela');
select tests.assert_eq((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b6' and type = 'admin_handover'), 1,
  'Beto recibe aviso de que ahora administra');

delete from auth.users where id = '00000000-0000-0000-0000-0000000000a6';
select tests.assert_eq((select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000a6'), 0, 'el perfil se borra');
select tests.assert_eq((select count(*) from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000a6'), 0,
  'sus participaciones se borran');
select tests.assert_eq((select count(*) from public.weight_records w where not exists (select 1 from public.challenge_members m where m.id = w.member_id)), 0,
  'no quedan registros de peso huérfanos');
select tests.assert_eq((select count(*) from public.audit_logs where subject_user_id = '00000000-0000-0000-0000-0000000000a6'), 0,
  'su bitácora personal se borra');
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'grupo') and status = 'active'), 1,
  'el reto del grupo sigue activo');

-- Beto sigue pudiendo usar el reto y ver la clasificación.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b6');
select tests.assert_eq((select jsonb_array_length(public.get_leaderboard((select v::uuid from ctx where k = 'grupo')) -> 'entries')), 2,
  'la clasificación queda con los que siguen');
commit;

-- Limpieza
delete from public.challenges where id in (select v::uuid from ctx where k in ('grupo', 'sola'));
delete from auth.users where email like '%6@test.local';
drop schema tests cascade;
