-- Pruebas de premios por intervalo: cada semana o cada mes (fase 9).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000aa', 'ana10@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000ba', 'beto10@test.local', '{"display_name":"Beto"}'),
  ('00000000-0000-0000-0000-0000000000ca', 'carla10@test.local', '{"display_name":"Carla"}');

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000aa');
insert into ctx values ('c', public.create_challenge('Reto semanal', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 60, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
-- Cada semana: 1.er lugar por puntos de la semana. Cada mes: 30 puntos en el mes (máximo 5 por mes).
insert into ctx values ('wk', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Ganador de la semana', '',
  'recognition', null, null, null, 1, null, 'rank_position', '{"position": 1}', 'weekly')::text);
insert into ctx values ('mo', public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Constancia del mes', '',
  'recognition', null, null, null, 5, null, 'points_total', '{"points": 30}', 'monthly')::text);
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'Meta semanal', '', 'recognition', null, null, null, 1, null, 'goal_reached', '{}', 'weekly')$q$,
  'un premio periódico no puede ser por objetivo cumplido');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), null, 'X', '', 'recognition', null, null, null, 1, null, 'rank_position', '{"position": 1}', 'daily')$q$,
  'frecuencia inválida');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000ba');
select * from public.join_challenge((select v from ctx where k = 'code'));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000ca');
select * from public.join_challenge((select v from ctx where k = 'code'));
commit;

-- El reto empezó hace 3 semanas, un lunes (así la primera semana es completa).
select set_config('retofit.internal', 'on', false);
insert into ctx values ('start', (date_trunc('week', public.challenge_today('UTC')::timestamp)::date - 21)::text);
update public.challenges set start_date = (select v::date from ctx where k = 'start')
 where id = (select v::uuid from ctx where k = 'c');
update public.challenge_members set joined_at = now() - interval '40 days' where challenge_id = (select v::uuid from ctx where k = 'c');
update public.challenges set status = 'active' where id = (select v::uuid from ctx where k = 'c');

-- Semana 1: Beto 3 registros, Carla 1. Semana 2: Carla 2, Beto 1. Semana 3: nadie.
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 90, ((select v::date from ctx where k = 'start') + d) + time '12:00'
  from public.challenge_members m, (values (0), (1), (2)) v(d) where m.user_id = '00000000-0000-0000-0000-0000000000ba';
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 70, ((select v::date from ctx where k = 'start') + d) + time '12:00'
  from public.challenge_members m, (values (3), (8), (9)) v(d) where m.user_id = '00000000-0000-0000-0000-0000000000ca';
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 89, ((select v::date from ctx where k = 'start') + 10) + time '12:00'
  from public.challenge_members m where m.user_id = '00000000-0000-0000-0000-0000000000ba';
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select set_config('retofit.internal', 'off', false);

create temporary view wk_winners as
  select a.period_start, p.display_name from public.reward_assignments a
    join public.challenge_members m on m.id = a.member_id join public.profiles p on p.id = m.user_id
   where a.reward_id = (select v::uuid from ctx where k = 'wk');

select tests.assert_eq((select count(*) from wk_winners where period_start = (select v::date from ctx where k = 'start')
  and display_name = 'Beto'), 1, 'semana 1: gana quien más puntos sumó');
select tests.assert_eq((select count(*) from wk_winners where period_start = (select v::date from ctx where k = 'start') + 7
  and display_name = 'Carla'), 1, 'semana 2: gana otra persona');
select tests.assert_eq((select count(*) from wk_winners where period_start >= (select v::date from ctx where k = 'start') + 14), 0,
  'semana sin puntos y semana en curso: nadie gana');
select tests.assert_eq((select count(*) from public.reward_period_evaluations e
  where e.reward_id = (select v::uuid from ctx where k = 'wk') and e.period_start = (select v::date from ctx where k = 'start') + 21), 0,
  'la semana en curso todavía no se cierra');
select tests.assert_eq((select count(*) from public.notifications where type = 'reward_earned'
  and payload ->> 'rewardName' = 'Ganador de la semana'), 2, 'cada ganador recibe aviso');

-- Volver a revisar no duplica.
select set_config('retofit.internal', 'on', false);
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select set_config('retofit.internal', 'off', false);
select tests.assert_eq((select count(*) from wk_winners), 2, 'revisar de nuevo no duplica');

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000aa');
select tests.assert_fails($q$select public.assign_reward_manually((select v::uuid from ctx where k = 'wk'), (select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000ca'))$q$,
  'los premios periódicos no se asignan a mano');
select tests.assert_fails($q$select public.save_reward((select v::uuid from ctx where k = 'c'), (select v::uuid from ctx where k = 'wk'), 'Ganador', '', 'recognition', null, null, null, 1, null, 'rank_position', '{"position": 1}', 'monthly')$q$,
  'no se cambia la frecuencia con ganadores');
select public.save_reward((select v::uuid from ctx where k = 'c'), (select v::uuid from ctx where k = 'wk'), 'Ganador semanal', '',
  'recognition', null, null, null, 1, null, 'rank_position', '{"position": 1}', 'weekly');
commit;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000ba');
select tests.assert_eq((select jsonb_array_length(r -> 'winners') from jsonb_array_elements(
  public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) -> 'rewards') r where r ->> 'recurrence' = 'weekly'), 2,
  'la lista muestra los ganadores de cada semana');
select tests.assert_eq(((public.list_challenge_rewards((select v::uuid from ctx where k = 'c')) -> 'me' -> 'week' ->> 'points') is not null)::int::bigint, 1,
  'la lista trae mis puntos de la semana en curso');
commit;

-- El premio de una sola vez sigue funcionando igual.
select tests.assert_eq((select count(*) from public.reward_assignments where reward_id = (select v::uuid from ctx where k = 'mo')
  and period_start is null), 0, 'el mensual no se entrega como premio único');

drop schema tests cascade;
