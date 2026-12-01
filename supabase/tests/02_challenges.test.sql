-- Pruebas de la API de retos, invitaciones y participantes (fase 2).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana2@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'beto2@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'carla2@test.local', '{"display_name":"Carla"}'),
  ('00000000-0000-0000-0000-0000000000d1', 'dario2@test.local', '{"display_name":"Dario"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'eva2@test.local', '{"display_name":"Eva"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

-- ---------------------------------------------------------------------------
-- Crear reto
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
insert into ctx values ('c1', public.create_challenge('Reto verano', public.challenge_today('America/Mexico_City'),
  public.challenge_today('America/Mexico_City') + 60, 'America/Mexico_City', 'Bajemos juntos')::text);
insert into ctx values ('code1', public.get_invite_code((select v::uuid from ctx where k = 'c1')));
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c1') and status = 'active'), 1, 'un reto que inicia hoy queda activo');
select tests.assert_eq((select count(*) from public.challenge_members where challenge_id = (select v::uuid from ctx where k = 'c1') and role = 'admin'), 1, 'el creador queda como administrador');
select tests.assert_eq((select count(*) from ctx where k = 'code1' and v ~ '^[A-HJ-NP-Z2-9]{8}$'), 1, 'se genera un código válido');
commit;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
select tests.assert_fails($q$select public.create_challenge('Pasado', current_date - 3, current_date + 30, 'UTC')$q$, 'no se crea un reto con inicio en el pasado');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
select tests.assert_fails($q$select public.create_challenge('Corto', current_date + 1, current_date + 3, 'UTC')$q$, 'duración mínima de 7 días');
rollback;
begin;
select tests.act_as(null);
select tests.assert_fails($q$select public.create_challenge('Anon', current_date + 1, current_date + 30, 'UTC')$q$, 'anon no puede crear retos');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b1');
select tests.assert_fails($q$insert into public.challenge_members (challenge_id, user_id) select v::uuid, auth.uid() from ctx where k = 'c1'$q$, 'no puede insertarse como miembro directamente');
rollback;

-- ---------------------------------------------------------------------------
-- Unirse con código
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b1');
select tests.assert_eq((select count(*) from public.preview_challenge_by_code((select lower(v) from ctx where k = 'code1')) where not already_member), 1, 'vista previa con el código en minúsculas');
select tests.assert_eq((select count(*) from public.preview_challenge_by_code('ZZZZZZZZ')), 0, 'un código inexistente no muestra nada');
select tests.assert_eq((select count(*) from public.join_challenge((select substr(v,1,4) || '-' || substr(v,5) from ctx where k = 'code1')) where result = 'joined'), 1, 'se une con el código (acepta guion)');
select tests.assert_eq((select count(*) from public.join_challenge((select v from ctx where k = 'code1')) where result = 'already_member'), 1, 'unirse dos veces no duplica');
select tests.assert_eq((select count(*) from public.get_invite_code((select v::uuid from ctx where k = 'c1')) g where g is not null), 0, 'un participante no obtiene el código');
select tests.assert_eq((select count(*) from public.list_my_challenges()), 1, 'el reto aparece en Mis retos');
commit;

select tests.assert_eq((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'member_joined'), 1, 'el admin recibe aviso de nuevo participante');

-- Regenerar código invalida el anterior
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b1');
select tests.assert_fails($q$select public.regenerate_invite_code((select v::uuid from ctx where k = 'c1'))$q$, 'un participante no regenera el código');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
insert into ctx values ('code2', public.regenerate_invite_code((select v::uuid from ctx where k = 'c1')));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c1');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'code1'))$q$, 'el código anterior deja de funcionar');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c1');
select tests.assert_eq((select count(*) from public.join_challenge((select v from ctx where k = 'code2')) where result = 'joined'), 1, 'el código nuevo funciona');
commit;

-- ---------------------------------------------------------------------------
-- Aprobación
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
update public.challenges set requires_approval = true where id = (select v::uuid from ctx where k = 'c1');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000d1');
select tests.assert_eq((select count(*) from public.join_challenge((select v from ctx where k = 'code2')) where result = 'pending'), 1, 'con aprobación activada queda pendiente');
select tests.assert_fails($q$select * from public.list_challenge_members((select v::uuid from ctx where k = 'c1'))$q$, 'un pendiente no ve la lista de participantes');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b1');
select tests.assert_eq((select count(*) from public.list_challenge_members((select v::uuid from ctx where k = 'c1'))), 3, 'un participante ve solo a los activos');
select tests.assert_fails($q$select public.approve_member((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000d1'))$q$, 'un participante no aprueba solicitudes');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
select tests.assert_eq((select count(*) from public.list_challenge_members((select v::uuid from ctx where k = 'c1')) where status = 'pending'), 1, 'el admin ve la solicitud pendiente');
select tests.assert_eq((select pending_requests from public.list_my_challenges() limit 1), 1, 'Mis retos muestra solicitudes pendientes al admin');
select public.approve_member((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000d1' and challenge_id = (select v::uuid from ctx where k = 'c1')));
select tests.assert_eq((select count(*) from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000d1' and status = 'active'), 1, 'el admin aprueba la solicitud');
commit;
select tests.assert_eq((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000d1' and type = 'membership_approved'), 1, 'el participante recibe aviso de aprobación');

-- ---------------------------------------------------------------------------
-- Cupo, salir, retirar
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
update public.challenges set max_participants = 4, requires_approval = false where id = (select v::uuid from ctx where k = 'c1');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000e1');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'code2'))$q$, 'no se puede entrar a un reto lleno');
rollback;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b1');
select public.leave_challenge((select v::uuid from ctx where k = 'c1'));
select tests.assert_eq((select count(*) from public.challenge_members where user_id = auth.uid() and status = 'left'), 1, 'el participante puede salir');
select tests.assert_eq((select count(*) from public.join_challenge((select v from ctx where k = 'code2')) where result = 'joined'), 1, 'y volver a entrar');
commit;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
select public.remove_member((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000c1' and challenge_id = (select v::uuid from ctx where k = 'c1')));
select tests.assert_fails($q$select public.leave_challenge((select v::uuid from ctx where k = 'c1'))$q$, 'el único admin no puede salir');
select tests.assert_fails($q$select public.remove_member((select id from public.challenge_members where user_id = auth.uid() and challenge_id = (select v::uuid from ctx where k = 'c1')))$q$, 'no se retira al creador');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c1');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'code2'))$q$, 'alguien retirado no puede volver a entrar');
rollback;

-- Nombrar otro admin
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
select public.set_member_role((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b1' and challenge_id = (select v::uuid from ctx where k = 'c1')), 'admin');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b1');
select tests.assert_eq((select count(*) from public.get_invite_code((select v::uuid from ctx where k = 'c1')) g where g is not null), 1, 'el nuevo admin ve el código');
select tests.assert_fails($q$select public.set_member_role((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000a1' and challenge_id = (select v::uuid from ctx where k = 'c1')), 'participant')$q$, 'nadie quita el rol de admin al creador');
rollback;

-- ---------------------------------------------------------------------------
-- Estados automáticos y bloqueo de objetivos
-- ---------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
insert into ctx values ('c2', public.create_challenge('Reto futuro', public.challenge_today('UTC') + 2, public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code3', public.get_invite_code((select v::uuid from ctx where k = 'c2')));
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c2') and status = 'pending'), 1, 'un reto futuro queda pendiente');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000e1');
select tests.assert_eq((select count(*) from public.join_challenge((select v from ctx where k = 'code3')) where result = 'joined'), 1, 'se puede entrar a un reto pendiente');
insert into public.participant_goals (member_id, start_weight_kg, target_weight_kg, start_date, target_date)
select id, 90, 84, current_date + 2, current_date + 40 from public.challenge_members where user_id = auth.uid() and challenge_id = (select v::uuid from ctx where k = 'c2');
update public.participant_goals set target_weight_kg = 85 where member_id in (select id from public.challenge_members where user_id = auth.uid());
select tests.assert_eq((select count(*) from public.participant_goals where target_weight_kg = 85), 1, 'antes del inicio el objetivo se puede editar');
commit;

-- Simula que llegó la fecha de inicio
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') where id = (select v::uuid from ctx where k = 'c2');
select set_config('retofit.internal', 'off', false);

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000e1');
select public.sync_my_challenge_statuses();
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c2') and status = 'active'), 1, 'el reto se activa en su fecha de inicio');
select tests.assert_eq((select count(*) from public.participant_goals where locked_at is not null and member_id in (select id from public.challenge_members where user_id = auth.uid())), 1, 'al iniciar, el objetivo queda bloqueado');
commit;

-- Ya pasó de la mitad
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 50 where id = (select v::uuid from ctx where k = 'c2');
select set_config('retofit.internal', 'off', false);
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000d1');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'code3'))$q$, 'no se entra después de la mitad del reto');
rollback;

-- Termina
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 40, end_date = public.challenge_today('UTC') - 1 where id = (select v::uuid from ctx where k = 'c2');
select set_config('retofit.internal', 'off', false);
select public.refresh_challenge_statuses();
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c2') and status = 'finished'), 1, 'el reto se finaliza después de su fecha de fin');

-- Cancelar
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000d1');
select tests.assert_fails($q$select public.cancel_challenge((select v::uuid from ctx where k = 'c1'))$q$, 'un participante no cancela el reto');
rollback;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a1');
select public.cancel_challenge((select v::uuid from ctx where k = 'c1'));
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c1') and status = 'cancelled'), 1, 'el admin cancela el reto');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000e1');
select tests.assert_fails($q$select * from public.join_challenge((select v from ctx where k = 'code2'))$q$, 'un reto cancelado no acepta participantes');
rollback;

-- Limpieza
delete from public.challenges where owner_id in (select id from auth.users where email like '%2@test.local');
delete from auth.users where email like '%2@test.local';
drop schema tests cascade;
