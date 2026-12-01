-- Pruebas de fotos privadas, registro sin conexión, meta grupal e invitaciones por correo (fase 8).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a8', 'ana8@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b8', 'beto8@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c8', 'carla8@test.local', '{"display_name":"Carla"}'),
  ('00000000-0000-0000-0000-0000000000d8', 'dario8@test.local', '{"display_name":"Dario"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a8');
insert into ctx values ('c', public.create_challenge('Reto grupo', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 80, 70);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 100, 90);
commit;

-- Invitaciones por correo.
select set_config('retofit.internal', 'on', false);
update public.challenges set requires_approval = true where id = (select v::uuid from ctx where k = 'c');
select set_config('retofit.internal', 'off', false);
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a8');
insert into ctx values ('inv', public.create_email_invitation((select v::uuid from ctx where k = 'c'), ' Carla8@Test.local '));
select tests.assert_eq((select count(*) from public.challenge_invitations where kind = 'email' and email = 'carla8@test.local'), 1,
  'la invitación guarda el correo normalizado');
select tests.assert_eq((select count(*) from ctx where k = 'inv' and v = public.create_email_invitation((select v::uuid from ctx where k = 'c'), 'carla8@test.local')), 1,
  'invitar dos veces al mismo correo reutiliza el código');
select tests.assert_fails($q$select public.create_email_invitation((select v::uuid from ctx where k = 'c'), 'no-es-correo')$q$, 'correo inválido');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
select tests.assert_fails($q$select public.create_email_invitation((select v::uuid from ctx where k = 'c'), 'x@y.com')$q$,
  'un participante no invita por correo');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c8');
select tests.assert_eq((select count(*) from public.preview_challenge_by_code((select v from ctx where k = 'inv'))), 1,
  'el código del correo muestra la vista previa');
select tests.assert_eq((select count(*) from public.join_challenge((select v from ctx where k = 'inv')) where result = 'joined'), 1,
  'con invitación por correo entra sin aprobación');
commit;
select tests.assert_eq((select count(*) from public.challenge_invitations where code = (select v from ctx where k = 'inv')
  and not is_active and accepted_by = '00000000-0000-0000-0000-0000000000c8'), 1, 'la invitación queda usada');
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000d8');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'inv'))$q$,
  'una invitación por correo es de un solo uso');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a8');
insert into ctx values ('inv2', public.create_email_invitation((select v::uuid from ctx where k = 'c'), 'dario8@test.local'));
select public.revoke_invitation((select id from public.challenge_invitations where code = (select v from ctx where k = 'inv2')));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000d8');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'inv2'))$q$,
  'una invitación revocada ya no sirve');
commit;

-- Meta grupal: premio cuando el promedio de avance llega al 50 %.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a8');
insert into ctx values ('rg', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Comida del grupo', '',
  'experience', null, null, null, 10, null, 'group_goal', '{"percent": 50}')::text);
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Grupo X', '', 'experience', null, null, null, 10, null, 'group_goal', '{"percent": 150}')$q$,
  'meta grupal fuera de rango');
commit;

select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 5 where id = (select v::uuid from ctx where k = 'c');
update public.challenge_members set joined_at = now() - interval '10 days' where challenge_id = (select v::uuid from ctx where k = 'c');
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select set_config('retofit.internal', 'off', false);

-- Ana llega al 80 % (72 kg); Beto al 10 % (99 kg): promedio 45 %, todavía no.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a8');
insert into public.weight_records (member_id, weight_kg) select id, 72 from public.challenge_members where user_id = auth.uid();
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
insert into public.weight_records (member_id, weight_kg, client_id)
  select id, 99, 'eeeeeeee-0000-4000-8000-000000000001' from public.challenge_members where user_id = auth.uid();
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'rg')), 0,
  'con 45 % de promedio no se gana la meta grupal');

-- Reenviar el mismo registro sin conexión no lo duplica.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
select tests.assert_fails($q$insert into public.weight_records (member_id, weight_kg, client_id) select id, 99, 'eeeeeeee-0000-4000-8000-000000000001' from public.challenge_members where user_id = auth.uid()$q$,
  'el mismo client_id no se guarda dos veces');
commit;

-- Beto baja a 97 (30 %): promedio 55 % → ganan Ana y Beto (Carla no tiene objetivo).
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
insert into public.weight_records (member_id, weight_kg, client_id)
  select id, 97, 'eeeeeeee-0000-4000-8000-000000000002' from public.challenge_members where user_id = auth.uid();
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'rg')), 2,
  'al llegar al 55 % ganan quienes tienen objetivo');
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c8');
select tests.assert_eq((select round((public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) ->> 'groupProgress')::numeric)::bigint), 55,
  'los premios muestran el avance del grupo');
commit;

-- Fotos privadas.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
insert into public.progress_photos (member_id, storage_path, note)
  select id, '00000000-0000-0000-0000-0000000000b8/11111111-0000-4000-8000-000000000001.jpg', 'Semana 1'
    from public.challenge_members where user_id = auth.uid();
select tests.assert_eq((select count(*) from public.progress_photos), 1, 'veo mi foto');
select tests.assert_fails($q$insert into public.progress_photos (member_id, storage_path) select id, '00000000-0000-0000-0000-0000000000a8/11111111-0000-4000-8000-000000000002.jpg' from public.challenge_members where user_id = auth.uid()$q$,
  'no se registra una foto en la carpeta de otra persona');
select tests.assert_fails($q$insert into public.progress_photos (member_id, storage_path) values ((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000a8' limit 1), '00000000-0000-0000-0000-0000000000b8/11111111-0000-4000-8000-000000000003.jpg')$q$,
  'no se agrega una foto al reto de otra persona');
commit;
-- Beto comparte su peso con el admin, pero las fotos siguen siendo privadas.
update public.challenge_members set share_weight_with_admin = true, share_weight = true where user_id = '00000000-0000-0000-0000-0000000000b8';
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a8');
select tests.assert_eq((select count(*) from public.progress_photos), 0, 'el admin no ve las fotos aunque se comparta el peso');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b8');
select tests.assert_eq((select jsonb_array_length((public.export_my_data() -> 'challenges' -> 0) -> 'progressPhotos')), 1,
  'exportar trae la lista de fotos');
delete from public.progress_photos;
select tests.assert_eq((select count(*) from public.progress_photos), 0, 'puedo borrar mi foto');
commit;

drop schema tests cascade;
