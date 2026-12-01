-- Pruebas de hábitos, rachas, agua y actividad (fase 7).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a7', 'ana7@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b7', 'beto7@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000c7', 'carla7@test.local', '{"display_name":"Carla"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a7');
insert into ctx values ('c', public.create_challenge('Reto hábitos', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select * from public.join_challenge((select v from ctx where k = 'code'));
commit;

-- Hábitos del reto (admin) y personales.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a7');
insert into ctx values ('h1', public.save_habit((select v::uuid from ctx where k = 'c'), null, 'Caminar 30 min', 'Cualquier ritmo', 'walk-outline')::text);
insert into ctx values ('h2', public.save_habit((select v::uuid from ctx where k = 'c'), null, 'Dormir 7 h')::text);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select tests.assert_fails($q$select public.save_habit((select v::uuid from ctx where k = 'c'), null, 'Mío del reto')$q$,
  'un participante no crea hábitos del reto');
insert into ctx values ('hp', public.save_habit((select v::uuid from ctx where k = 'c'), null, 'Leer 10 páginas', '', null, true)::text);
select tests.assert_fails($q$select public.save_habit((select v::uuid from ctx where k = 'c'), null, 'X', '', null, true)$q$, 'nombre muy corto');
select tests.assert_fails($q$insert into public.habits (member_id, name) values ((select id from public.challenge_members where user_id = auth.uid()), 'Directo')$q$,
  'ya no se insertan hábitos directo');
select tests.assert_fails($q$select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC'), true)$q$,
  'no se marcan hábitos antes de que inicie el reto');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c7');
select tests.assert_fails($q$select public.get_my_habits((select v::uuid from ctx where k = 'c'))$q$, 'alguien de fuera no ve los hábitos');
select tests.assert_fails($q$select public.set_habit_done((select v::uuid from ctx where k = 'hp'), public.challenge_today('UTC'), true)$q$,
  'nadie marca el hábito personal de otro');
commit;

-- Premios por hábitos: 5 hábitos cumplidos y racha de 3 días.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a7');
insert into ctx values ('rc', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Cinco hábitos', '',
  'recognition', null, null, null, 5, null, 'habits_count', '{"count": 5}')::text);
insert into ctx values ('rs', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Racha de 3', '',
  'recognition', null, null, null, 5, null, 'streak', '{"days": 3}')::text);
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Racha 1', '', 'recognition', null, null, null, 1, null, 'streak', '{"days": 1}')$q$,
  'una racha necesita al menos 2 días');
commit;

-- Inicia el reto hace 5 días.
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 5 where id = (select v::uuid from ctx where k = 'c');
update public.challenge_members set joined_at = now() - interval '10 days' where challenge_id = (select v::uuid from ctx where k = 'c');
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select set_config('retofit.internal', 'off', false);

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select tests.assert_fails($q$select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC') - 3, true)$q$,
  'no se marcan días de hace más de 2 días');
select tests.assert_fails($q$select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC') + 1, true)$q$,
  'no se marcan días futuros');
select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC') - 2, true);
select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC') - 1, true);
select public.set_habit_done((select v::uuid from ctx where k = 'h2'), public.challenge_today('UTC') - 1, true);
select public.set_habit_done((select v::uuid from ctx where k = 'hp'), public.challenge_today('UTC'), true);
-- Marcar dos veces no duplica nada.
select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC') - 1, true);
commit;

create temporary view me7 as
  select m.* from public.challenge_members m
   where m.challenge_id = (select v::uuid from ctx where k = 'c') and m.user_id = '00000000-0000-0000-0000-0000000000b7';
grant select on me7 to authenticated;

select tests.assert_eq((select count(*) from public.points_transactions t where t.member_id = (select id from me7) and t.reason = 'habit'), 3,
  'puntos por cada hábito del reto, uno por día (el personal no suma)');
select tests.assert_eq((select total_points from me7), 15, '3 hábitos x 5 puntos');
select tests.assert_eq((select best_streak from public.member_habit_stats((select id from me7))), 2, 'racha de 2 días');
select tests.assert_eq((select current_streak from public.member_habit_stats((select id from me7))), 2, 'la racha sigue viva si ayer cumpliste');
select tests.assert_eq((select count(*) from public.reward_assignments a where a.member_id = (select id from me7)), 0,
  'aún no gana premios de hábitos');

-- Hoy cumple los 2 hábitos del reto: 5 hábitos y racha de 3 → gana ambos premios.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select public.set_habit_done((select v::uuid from ctx where k = 'h1'), public.challenge_today('UTC'), true);
select public.set_habit_done((select v::uuid from ctx where k = 'h2'), public.challenge_today('UTC'), true);
commit;
select tests.assert_eq((select habits_done from public.member_habit_stats((select id from me7))), 5, '5 hábitos del reto cumplidos');
select tests.assert_eq((select best_streak from public.member_habit_stats((select id from me7))), 3, 'racha de 3 días');
select tests.assert_eq((select count(*) from public.reward_assignments a where a.member_id = (select id from me7)), 2,
  'gana los premios de 5 hábitos y racha de 3');
select tests.assert_eq((select count(*) from public.notifications n where n.user_id = '00000000-0000-0000-0000-0000000000b7' and n.type = 'reward_earned'), 2,
  'recibe el aviso de cada premio');

-- Desmarcar quita los puntos de ese día, pero el premio ganado no se pierde.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select public.set_habit_done((select v::uuid from ctx where k = 'h2'), public.challenge_today('UTC'), false);
commit;
select tests.assert_eq((select total_points from me7), 20, 'desmarcar quita 5 puntos');
select tests.assert_eq((select count(*) from public.reward_assignments a where a.member_id = (select id from me7)), 2,
  'los premios ganados se quedan');

-- Lo que ve la app.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select tests.assert_eq((select jsonb_array_length(public.get_my_habits((select v::uuid from ctx where k = 'c')) -> 'habits')), 3,
  've los 2 hábitos del reto y su hábito personal');
select tests.assert_eq((select (public.get_my_habits((select v::uuid from ctx where k = 'c')) -> 'stats' ->> 'habitsDone')::int), 4,
  'el resumen cuenta hábitos del reto cumplidos');
select tests.assert_eq((select ((public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) -> 'me') ->> 'bestStreak')::int), 3,
  'los premios muestran mi mejor racha');
commit;

-- Pausar un hábito: el admin lo sigue viendo, el participante ya no.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a7');
select public.save_habit((select v::uuid from ctx where k = 'c'), (select v::uuid from ctx where k = 'h2'), 'Dormir 7 h', '', null, false, false);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select tests.assert_eq((select jsonb_array_length(public.get_my_habits((select v::uuid from ctx where k = 'c')) -> 'habits')), 2,
  'un hábito pausado no aparece al participante');
select tests.assert_fails($q$select public.set_habit_done((select v::uuid from ctx where k = 'h2'), public.challenge_today('UTC'), true)$q$,
  'un hábito pausado no se marca');
commit;

-- Agua y actividad: privada y validada.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select public.log_daily_activity(public.challenge_today('UTC'), 1500, 8000, 40);
select public.log_daily_activity(public.challenge_today('UTC'), 2000, 8000, 45);
select tests.assert_eq((select water_ml from public.daily_activity where local_day = public.challenge_today('UTC')), 2000,
  'el agua del día se actualiza, no se duplica');
select tests.assert_fails($q$select public.log_daily_activity(public.challenge_today('UTC'), 20000, null, null)$q$, 'agua fuera de rango');
select tests.assert_fails($q$select public.log_daily_activity(public.challenge_today('UTC') - 10, 500, null, null)$q$, 'día muy antiguo');
select tests.assert_fails($q$insert into public.daily_activity (user_id, local_day, water_ml) values (auth.uid(), current_date - 1, 1)$q$,
  'no se inserta actividad directo');
select tests.assert_eq((select (public.get_my_habits((select v::uuid from ctx where k = 'c')) -> 'activity' ->> 'steps')::int), 8000,
  'la actividad del día aparece en mis hábitos');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a7');
select tests.assert_eq((select count(*) from public.daily_activity), 0, 'el admin no ve el agua ni la actividad de otros');
select tests.assert_eq((select count(*) from public.habit_records), 0, 'el admin no ve los hábitos marcados de otros');
commit;

-- Exportar incluye actividad y hábitos personales.
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b7');
select tests.assert_eq((select jsonb_array_length(public.export_my_data() -> 'dailyActivity')), 1, 'exportar trae la actividad');
select tests.assert_eq((select jsonb_array_length((public.export_my_data() -> 'challenges' -> 0) -> 'personalHabits')), 1,
  'exportar trae los hábitos personales');
commit;

drop schema tests cascade;
