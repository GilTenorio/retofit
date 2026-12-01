-- Pruebas de puntos, insignias, clasificación y cierre del reto (fase 4).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a4', 'ana4@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'beto4@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c4', 'carla4@test.local', '{"display_name":"Carla"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'dario4@test.local', '{"display_name":"Darío"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

-- Reto diario por % de avance; Beto comparte sus kilos, Carla no.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a4');
insert into ctx values ('c', public.create_challenge('Reto puntos', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 80, 70);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b4');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 100, 90);
update public.challenge_members set share_weight = true where user_id = auth.uid();
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c4');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 70, 65);
commit;

-- El reto empezó hace 13 días (simulado) y todos estaban desde antes.
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 13 where id = (select v::uuid from ctx where k = 'c');
update public.challenge_members set joined_at = now() - interval '20 days' where challenge_id = (select v::uuid from ctx where k = 'c');
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));

-- Beto: 14 días seguidos bajando de 100 a 94 kg (60 %). Carla: 2 registros (69 kg, 20 %).
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 100 - (13 - d) * 6.0 / 13, now() - make_interval(days => d)
  from public.challenge_members m, generate_series(0, 13) d
 where m.user_id = '00000000-0000-0000-0000-0000000000b4';
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, w, now() - make_interval(days => d)
  from public.challenge_members m, (values (5, 69.5), (1, 69.0)) v(d, w)
 where m.user_id = '00000000-0000-0000-0000-0000000000c4';
select set_config('retofit.internal', 'off', false);

create temporary view beto_tx as
  select t.* from public.points_transactions t join public.challenge_members m on m.id = t.member_id
   where m.user_id = '00000000-0000-0000-0000-0000000000b4';

select tests.assert_eq((select count(*) from beto_tx where reason = 'weight_log'), 14, 'un punto de registro por día');
select tests.assert_eq((select sum(points) from beto_tx where reason = 'weight_log'), 140, 'cada registro diario vale lo configurado (10)');
select tests.assert_eq((select (count(*) >= 1)::int from beto_tx where reason = 'week_completed'), 1, 'semana completa al registrar los 7 días');
select tests.assert_eq((select count(*) from beto_tx where reason = 'milestone'), 1, 'hito del 50 % una sola vez');
select tests.assert_eq((select count(*) from beto_tx where reason = 'goal_reached'), 0, 'sin objetivo alcanzado al 60 %');
select tests.assert_eq((select total_points from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b4'),
  (select sum(points) from beto_tx), 'total_points es la suma del libro mayor');

-- Registrar dos veces el mismo día no suma puntos.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b4');
insert into public.weight_records (member_id, weight_kg) select id, 93.9 from public.challenge_members where user_id = auth.uid();
commit;
select tests.assert_eq((select count(*) from beto_tx where reason = 'weight_log'), 14, 'el segundo registro del día no suma');
select tests.assert_eq((select count(*) from beto_tx where reason = 'milestone'), 1, 'el hito no se repite');

-- Nadie llama la función interna ni escribe puntos.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b4');
select tests.assert_fails($q$select public.recalculate_member_scoring((select id from public.challenge_members where user_id = auth.uid()))$q$,
  'el cliente no puede recalcular puntos');
select tests.assert_fails($q$select public.finalize_challenge_ranking((select v::uuid from ctx where k = 'c'))$q$,
  'el cliente no puede cerrar la clasificación');
select tests.assert_fails($q$update public.challenge_members set total_points = 9999 where user_id = auth.uid()$q$,
  'el cliente no cambia total_points');
rollback;

-- Borrar los registros de hoy quita el punto de hoy.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b4');
update public.weight_records set deleted_at = now()
 where local_day = public.challenge_today('UTC')
   and member_id = (select id from public.challenge_members where user_id = auth.uid());
commit;
select tests.assert_eq((select count(*) from beto_tx where reason = 'weight_log'), 13, 'borrar los registros del día retira su punto');
select tests.assert_eq((select total_points from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b4'),
  (select sum(points) from beto_tx), 'el total se ajusta al borrar');

-- Insignias y avisos
select tests.assert_eq((select count(*) from public.user_achievements u join public.achievements a on a.id = u.achievement_id
  where u.user_id = '00000000-0000-0000-0000-0000000000b4' and a.code in ('first_step', 'week_completed', 'halfway')), 3,
  'Beto obtiene primer paso, semana completa y mitad del camino');
select tests.assert_eq((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b4'
  and type = 'achievement_unlocked'), 5, 'un aviso por insignia nueva (también racha de 7 y primer día), sin duplicados');

-- Clasificación con privacidad
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c4');
create temporary table lb as
  select e.value as j from jsonb_array_elements(public.get_leaderboard((select v::uuid from ctx where k = 'c')) -> 'entries') e;
select tests.assert_eq((select count(*) from lb), 3, 'la clasificación incluye a los 3 participantes');
select tests.assert_eq((select (j ->> 'rank')::int from lb where j ->> 'displayName' = 'Beto'), 1, 'Beto va primero por % de avance');
select tests.assert_eq((select (j ->> 'rank')::int from lb where j ->> 'displayName' = 'Ana'), 3, 'Ana sin registros va al final');
select tests.assert_eq((select (j -> 'weightChangeKg' <> 'null'::jsonb)::int from lb where j ->> 'displayName' = 'Beto'), 1,
  'se ven los kilos de quien los comparte');
select tests.assert_eq((select (j -> 'weightChangeKg' <> 'null'::jsonb)::int from lb where (j ->> 'isMe')::boolean), 1,
  'cada quien ve sus propios kilos');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b4');
select tests.assert_eq((select (e.value -> 'weightChangeKg' = 'null'::jsonb)::int
  from jsonb_array_elements(public.get_leaderboard((select v::uuid from ctx where k = 'c')) -> 'entries') e
  where e.value ->> 'displayName' = 'Carla'), 1, 'nunca se devuelven los kilos de quien no los comparte');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a4');
select tests.assert_eq((select (e.value -> 'weightChangeKg' = 'null'::jsonb)::int
  from jsonb_array_elements(public.get_leaderboard((select v::uuid from ctx where k = 'c')) -> 'entries') e
  where e.value ->> 'displayName' = 'Carla'), 1, 'el admin tampoco ve kilos sin autorización');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000d4');
select tests.assert_fails($q$select public.get_leaderboard((select v::uuid from ctx where k = 'c'))$q$, 'quien no participa no ve la clasificación');
rollback;

-- Cierre: clasificación congelada, campeón y avisos
select set_config('retofit.internal', 'on', false);
update public.challenges set end_date = public.challenge_today('UTC') - 1 where id = (select v::uuid from ctx where k = 'c');
select set_config('retofit.internal', 'off', false);
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c') and status = 'finished'), 1,
  'el reto termina después de su fecha de fin');
select tests.assert_eq((select count(*) from public.challenge_members where challenge_id = (select v::uuid from ctx where k = 'c')
  and final_rank is not null), 3, 'todos quedan con lugar final');
select tests.assert_eq((select final_rank from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b4'
  and challenge_id = (select v::uuid from ctx where k = 'c')), 1, 'Beto queda en primer lugar');
select tests.assert_eq((select count(*) from public.user_achievements u join public.achievements a on a.id = u.achievement_id
  where u.user_id = '00000000-0000-0000-0000-0000000000b4' and a.code = 'challenge_champion'), 1, 'el primer lugar gana la insignia de campeón');
select tests.assert_eq((select count(*) from public.notifications where type = 'challenge_finished'
  and payload ->> 'challengeId' = (select v from ctx where k = 'c')), 3, 'cada participante recibe su lugar final');
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c4');
select tests.assert_eq((public.get_leaderboard((select v::uuid from ctx where k = 'c')) ->> 'frozen')::boolean::int, 1,
  'la clasificación final queda congelada');
commit;
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select tests.assert_eq((select count(*) from public.notifications where type = 'challenge_finished'
  and payload ->> 'challengeId' = (select v from ctx where k = 'c')), 3, 'el cierre no se repite');

-- Limpieza
drop view beto_tx;
delete from public.challenges where owner_id in (select id from auth.users where email like '%4@test.local');
delete from auth.users where email like '%4@test.local';
drop schema tests cascade;
