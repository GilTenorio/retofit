-- Pruebas del motor de recompensas, entregas y notificaciones (fase 5).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a5', 'ana5@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b5', 'beto5@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c5', 'carla5@test.local', '{"display_name":"Carla"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

-- Ana (admin) crea el reto; Beto y Carla se unen con objetivo.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a5');
insert into ctx values ('c', public.create_challenge('Reto premios', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b5');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 100, 90);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c5');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 80, 70);
commit;

create temporary view m5 as
  select m.id, p.display_name as name from public.challenge_members m join public.profiles p on p.id = m.user_id
   where m.challenge_id = (select v::uuid from ctx where k = 'c');
grant select on m5 to authenticated;

-- Recompensas: 1.er lugar, objetivo alcanzado (1 disponible), 50 % de avance (2), 500 puntos, manual.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a5');
insert into ctx values ('first', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Primer lugar', 'Para quien gane',
  'money', 'trophy-outline', 1000, 'mxn', 1, null, 'rank_position', '{"position": 1}')::text);
insert into ctx values ('goal', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Meta cumplida', '',
  'gift_card', null, 500, null, 1, null, 'goal_reached', '{}')::text);
insert into ctx values ('half', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Mitad del camino', '',
  'experience', null, null, null, 2, null, 'progress_percent', '{"percent": 50}')::text);
insert into ctx values ('pts', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Constancia', '',
  'recognition', null, null, null, 5, null, 'points_total', '{"points": 500}')::text);
insert into ctx values ('man', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Espíritu de equipo', '',
  'product', null, null, null, 1, null, 'manual', '{}')::text);
commit;

select tests.assert_eq((select count(*) from public.rewards where challenge_id = (select v::uuid from ctx where k = 'c')), 5,
  'el admin crea recompensas con save_reward');
select tests.assert_eq((select count(*) from public.rewards where currency = 'MXN' and name = 'Primer lugar'), 1,
  'la moneda se normaliza en mayúsculas');
select tests.assert_eq((select count(*) from public.reward_assignments a join public.rewards r on r.id = a.reward_id
  where r.challenge_id = (select v::uuid from ctx where k = 'c')), 0, 'nadie gana nada antes de iniciar');

-- Validaciones y permisos.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a5');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'X premio', '', 'money', null, null, null, 1, null, 'rank_position', '{"position": 0}')$q$,
  'posición fuera de rango');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'X premio', '', 'money', null, null, null, 1, null, 'progress_percent', '{"percent": "mucho"}')$q$,
  'porcentaje no numérico');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'X premio', '', 'money', null, null, null, 1, null, 'streak', '{}')$q$,
  'condición aún no soportada');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'X premio', '', 'dinero', null, null, null, 1, null, 'manual', '{}')$q$,
  'tipo inválido');
select tests.assert_fails($q$insert into public.rewards (challenge_id, name, type) values ((select v::uuid from ctx where k = 'c'), 'Directo', 'money')$q$,
  'el admin ya no inserta recompensas directo');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b5');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Mío', '', 'money', null, null, null, 1, null, 'manual', '{}')$q$,
  'un participante no crea recompensas');
select tests.assert_fails($q$select public.evaluate_member_rewards((select id from public.challenge_members where user_id = auth.uid()))$q$,
  'el cliente no llama al motor interno');
select tests.assert_fails($q$insert into public.reward_assignments (reward_id, member_id) values ((select v::uuid from ctx where k = 'man'), (select id from public.challenge_members where user_id = auth.uid()))$q$,
  'nadie se asigna recompensas directo');
select tests.assert_eq((select jsonb_array_length(public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) -> 'rewards')), 5,
  'el participante ve las recompensas del reto');
select tests.assert_eq((select (public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) -> 'members' = 'null'::jsonb)::int), 1,
  'el participante no recibe la lista de miembros para asignar');
commit;

-- Inicia el reto (simulado) y llegan los registros.
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 5 where id = (select v::uuid from ctx where k = 'c');
update public.challenge_members set joined_at = now() - interval '10 days' where challenge_id = (select v::uuid from ctx where k = 'c');
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select set_config('retofit.internal', 'off', false);

select tests.assert_eq((select count(*) from public.notifications n join public.challenge_members m on m.user_id = n.user_id
  where n.type = 'challenge_started' and m.challenge_id = (select v::uuid from ctx where k = 'c')), 3,
  'aviso de inicio a los 3 participantes');

-- Carla registra 75 kg (50 %): gana "mitad del camino" (aún no llega a 500 puntos).
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c5');
insert into public.weight_records (member_id, weight_kg) select id, 75 from public.challenge_members where user_id = auth.uid();
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'half')
  and member_id = (select id from m5 where name = 'Carla') and status = 'earned'), 1, 'Carla gana la recompensa del 50 % sola');
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'goal')), 0,
  'nadie ha cumplido su meta');
select tests.assert_eq((select count(*) from public.notifications n join auth.users u on u.id = n.user_id
  where u.email = 'carla5@test.local' and n.type = 'reward_earned' and n.payload ->> 'rewardName' = 'Mitad del camino'), 1,
  'Carla recibe aviso de su recompensa');
select tests.assert_eq((select count(*) from public.notifications n join auth.users u on u.id = n.user_id
  where u.email = 'ana5@test.local' and n.type = 'reward_member_earned'), 1, 'la admin recibe aviso del ganador');

-- Beto llega a su meta (90 kg): gana meta cumplida y mitad del camino; Carla ya no puede ganar "meta" (cantidad 1).
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b5');
insert into public.weight_records (member_id, weight_kg, recorded_at)
select id, 90, now() - interval '1 day' from public.challenge_members where user_id = auth.uid();
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c5');
insert into public.weight_records (member_id, weight_kg) select id, 70 from public.challenge_members where user_id = auth.uid();
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'goal')), 1,
  'la cantidad limita a un ganador');
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'goal')
  and member_id = (select id from m5 where name = 'Beto')), 1, 'gana quien llegó primero');
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'half')), 2,
  'dos ganadores del 50 %');

-- Editar un registro hacia arriba no quita una recompensa ganada.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c5');
update public.weight_records set weight_kg = 79 where member_id = (select id from public.challenge_members where user_id = auth.uid())
   and weight_kg = 70;
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'half')
  and member_id = (select id from m5 where name = 'Carla')), 1, 'una recompensa ganada no se pierde');

-- Bajar la meta de puntos la evalúa al guardar.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a5');
select public.save_reward((select v::uuid from ctx where k = 'c'), (select v::uuid from ctx where k = 'pts'), 'Constancia', '',
  'recognition', null, null, null, 5, null, 'points_total', '{"points": 5}');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), (select v::uuid from ctx where k = 'half'), 'Mitad', '', 'experience', null, null, null, 1, null, 'progress_percent', '{"percent": 50}')$q$,
  'la cantidad no baja de los ganadores actuales');
commit;
select tests.assert_eq((select count(*) from public.reward_rules where reward_id = (select v::uuid from ctx where k = 'pts')), 1,
  'editar no duplica la condición');
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'pts')), 2,
  'al editar la condición se entregan las que ya se cumplen');

-- Asignación manual y entrega.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a5');
insert into ctx values ('asg', public.assign_reward_manually((select v::uuid from ctx where k = 'man'), (select id from m5 where name = 'Carla'), 'Siempre motiva')::text);
select tests.assert_fails($q$select public.assign_reward_manually((select v::uuid from ctx where k = 'man'), (select id from m5 where name = 'Beto'))$q$,
  'no se asigna más de la cantidad');
select tests.assert_fails($q$select public.assign_reward_manually((select v::uuid from ctx where k = 'man'), (select id from m5 where name = 'Carla'))$q$,
  'no se asigna dos veces');
select public.set_reward_assignment_status((select v::uuid from ctx where k = 'asg'), 'pending_delivery');
select public.set_reward_assignment_status((select v::uuid from ctx where k = 'asg'), 'delivered');
select tests.assert_fails($q$select public.set_reward_assignment_status((select v::uuid from ctx where k = 'asg'), 'locked')$q$,
  'estado inválido');
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where id = (select v::uuid from ctx where k = 'asg')
  and status = 'delivered' and delivered_at is not null and assigned_by is not null), 1, 'la recompensa queda entregada');
select tests.assert_eq((select count(*) from public.notifications n join auth.users u on u.id = n.user_id
  where u.email = 'carla5@test.local' and n.type = 'reward_status'), 2, 'Carla recibe aviso de pendiente y de entregada');
select tests.assert_eq((select count(*) from public.notifications n join auth.users u on u.id = n.user_id
  where u.email = 'ana5@test.local' and n.type = 'reward_member_earned' and (n.payload ->> 'manual')::boolean), 0,
  'la admin no se avisa a sí misma de lo que asignó');
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b5');
select tests.assert_fails($q$select public.set_reward_assignment_status((select v::uuid from ctx where k = 'asg'), 'earned')$q$,
  'un participante no cambia entregas');
select tests.assert_fails($q$select public.assign_reward_manually((select v::uuid from ctx where k = 'man'), (select id from public.challenge_members where user_id = auth.uid()))$q$,
  'un participante no se asigna recompensas');
delete from public.reward_assignments where id = (select v::uuid from ctx where k = 'asg');
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where id = (select v::uuid from ctx where k = 'asg')), 1,
  'un participante no borra ganadores');

-- Lista para Beto: su avance y los ganadores.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b5');
select tests.assert_eq((select (public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) #>> '{me,progressPercent}')::numeric::int), 100,
  'Beto ve su avance');
select tests.assert_eq((select count(*) from jsonb_array_elements(public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) -> 'rewards') r,
  jsonb_array_elements(r -> 'winners') w where (w ->> 'isMe')::boolean), 3, 'Beto ve las 3 recompensas que ganó');
commit;

-- Al terminar el reto, el primer lugar gana su recompensa.
select set_config('retofit.internal', 'on', false);
update public.challenges set end_date = public.challenge_today('UTC') - 1 where id = (select v::uuid from ctx where k = 'c');
select set_config('retofit.internal', 'off', false);
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'first')
  and member_id = (select id from public.challenge_members where final_rank = 1 and challenge_id = (select v::uuid from ctx where k = 'c'))), 1,
  'el primer lugar gana su recompensa al cerrar');
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'first')
  and member_id = (select id from m5 where name = 'Beto')), 1, 'Beto (100 %) es el primer lugar');

-- El admin puede quitar un ganador.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a5');
delete from public.reward_assignments where id = (select v::uuid from ctx where k = 'asg');
commit;
select tests.assert_eq((select count(*) from public.reward_assignments where id = (select v::uuid from ctx where k = 'asg')), 0,
  'el admin quita un ganador');

-- Limpieza
drop view m5;
delete from public.challenges where owner_id in (select id from auth.users where email like '%5@test.local');
delete from auth.users where email like '%5@test.local';
drop schema tests cascade;
