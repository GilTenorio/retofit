-- Pruebas de insignias avanzadas y del panel de superadministrador (fase 9).
\set ON_ERROR_STOP 1
set client_min_messages = notice;
\ir _helpers.sql

insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000000a9', 'ana9@test.local', '{"display_name":"Ana"}', now()),
  ('00000000-0000-0000-0000-0000000000b9', 'beto9@test.local', '{"display_name":"Beto"}', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000c9', 'carla9@test.local', '{"display_name":"Carlota"}', null),
  ('00000000-0000-0000-0000-0000000000d9', 'dario9@test.local', '{"display_name":"Dario"}', null);

create temporary table ctx (k text primary key, v text);
grant all on ctx to authenticated;

create temporary view badges9 as
  select u.user_id, a.code, u.challenge_id from public.user_achievements u join public.achievements a on a.id = u.achievement_id
   where u.user_id::text like '00000000-0000-0000-0000-0000000000_9';
grant select on badges9 to authenticated;

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a9');
insert into ctx values ('c', public.create_challenge('Reto insignias', public.challenge_today('UTC') + 1,
  public.challenge_today('UTC') + 40, 'UTC')::text);
insert into ctx values ('code', public.get_invite_code((select v::uuid from ctx where k = 'c')));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b9');
select * from public.join_challenge((select v from ctx where k = 'code'));
select public.set_my_goal((select v::uuid from ctx where k = 'c'), 100, 90);
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c9');
select * from public.join_challenge((select v from ctx where k = 'code'));
commit;

-- El reto empezó hace 20 días.
select set_config('retofit.internal', 'on', false);
update public.challenges set start_date = public.challenge_today('UTC') - 20 where id = (select v::uuid from ctx where k = 'c');
update public.challenge_members set joined_at = now() - interval '30 days' where challenge_id = (select v::uuid from ctx where k = 'c');
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));

-- Beto: 7 días seguidos desde el primer día, una pausa de 9 días y vuelve. Carla: un solo registro.
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 100 - (20 - d) * 0.2, now() - make_interval(days => d)
  from public.challenge_members m, generate_series(14, 20) d
 where m.user_id = '00000000-0000-0000-0000-0000000000b9';
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 98, now() - interval '5 days' from public.challenge_members m where m.user_id = '00000000-0000-0000-0000-0000000000b9';
insert into public.weight_records (member_id, weight_kg, recorded_at)
select m.id, 70, now() - interval '3 days' from public.challenge_members m where m.user_id = '00000000-0000-0000-0000-0000000000c9';
select set_config('retofit.internal', 'off', false);

select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000b9' and code = 'streak_7'), 1,
  'racha de 7 días de peso');
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000b9' and code = 'early_bird'), 1,
  'registró el día en que empezó el reto');
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000b9' and code = 'comeback'), 1,
  'volvió después de una pausa de más de una semana');
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000c9'
  and code in ('streak_7', 'early_bird', 'comeback')), 0, 'Carla no gana insignias que no le tocan');
select tests.assert_eq((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b9'
  and type = 'achievement_unlocked' and payload ->> 'code' = 'comeback'), 1, 'cada insignia nueva avisa');

-- Racha de hábitos del reto: 7 días.
select set_config('retofit.internal', 'on', false);
insert into public.habits (challenge_id, name) values ((select v::uuid from ctx where k = 'c'), 'Caminar');
insert into public.habit_records (habit_id, member_id, local_day)
select h.id, m.id, public.challenge_today('UTC') - d
  from public.habits h, public.challenge_members m, generate_series(1, 7) d
 where h.challenge_id = (select v::uuid from ctx where k = 'c') and m.user_id = '00000000-0000-0000-0000-0000000000c9';
select public.recalculate_member_scoring((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000c9'));
-- Puntos acumulados: 500 con un ajuste manual.
insert into public.points_transactions (member_id, reason, points, local_day)
select id, 'manual', 500, public.challenge_today('UTC') from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b9';
select public.recalculate_member_scoring((select id from public.challenge_members where user_id = '00000000-0000-0000-0000-0000000000b9'));
select set_config('retofit.internal', 'off', false);
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000c9' and code = 'habit_streak_7'), 1,
  'racha de 7 días de hábitos');
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000c9' and code = 'habit_streak_30'), 0,
  'todavía no llega a 30 días de hábitos');
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000b9' and code = 'points_500'), 1,
  '500 puntos en un reto');
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000b9' and code = 'points_1000'), 0,
  'todavía no llega a 1000 puntos');

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b9');
select tests.assert_eq(((public.get_my_badge_progress() ->> 'weightStreak')::int)::bigint, 7, 'avance: racha de peso');
select tests.assert_eq(((public.get_my_badge_progress() ->> 'points')::int >= 500)::int::bigint, 1, 'avance: puntos');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000c9');
select tests.assert_eq(((public.get_my_badge_progress() ->> 'habitStreak')::int)::bigint, 7, 'avance: racha de hábitos');
commit;

-- Cierre: podio para los lugares con avance o puntos.
select set_config('retofit.internal', 'on', false);
update public.challenges set end_date = public.challenge_today('UTC') - 1 where id = (select v::uuid from ctx where k = 'c');
select set_config('retofit.internal', 'off', false);
select public.refresh_challenge_statuses((select v::uuid from ctx where k = 'c'));
select tests.assert_eq((select count(*) from badges9 where code = 'podium' and challenge_id = (select v::uuid from ctx where k = 'c')), 2,
  'podio para quienes terminan del 1 al 3 con avance o puntos');
select tests.assert_eq((select count(*) from badges9 where code = 'veteran'), 0, 'veterano hasta terminar 3 retos');

-- Veterano: Beto termina otros 2 retos (simulados).
select set_config('retofit.internal', 'on', false);
update public.challenge_members set final_rank = 2 where user_id = '00000000-0000-0000-0000-0000000000b9';
do $$
declare v_c uuid;
begin
  for i in 1..2 loop
    insert into public.challenges (name, start_date, end_date, timezone, status, owner_id)
    values ('Viejo ' || i, current_date - 60, current_date - 30, 'UTC', 'finished', '00000000-0000-0000-0000-0000000000b9')
    returning id into v_c;
    insert into public.challenge_members (challenge_id, user_id, role, status, final_rank)
    values (v_c, '00000000-0000-0000-0000-0000000000b9', 'admin', 'active', case when i = 2 then null else 1 end);
  end loop;
end $$;
select public.finalize_challenge_ranking(id) from public.challenges where name = 'Viejo 2';
select set_config('retofit.internal', 'off', false);
select tests.assert_eq((select count(*) from badges9 where user_id = '00000000-0000-0000-0000-0000000000b9' and code = 'veteran'
  and challenge_id is null), 1, 'veterano al terminar 3 retos (insignia general)');

-- -------------------------------------------------------------------------
-- Superadministrador
-- -------------------------------------------------------------------------
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b9');
select tests.assert_fails($q$select public.admin_stats()$q$, 'un usuario normal no ve el panel');
select tests.assert_fails($q$select * from public.admin_list_users()$q$, 'un usuario normal no lista usuarios');
select tests.assert_fails($q$select public.admin_set_superadmin('00000000-0000-0000-0000-0000000000b9', true)$q$, 'nadie se hace superadmin solo');
select tests.assert_fails($q$update public.profiles set suspended_at = null where id = auth.uid()$q$, 'nadie quita su propia suspensión');
select tests.assert_fails($q$update public.app_settings set allow_challenge_creation = false$q$, 'la configuración no se cambia directo');
select tests.assert_eq((select count(*) from public.app_settings), 1, 'todos leen la configuración general');
commit;

-- Gil se da el rol desde el SQL Editor (sin sesión).
update public.profiles set is_superadmin = true where id = '00000000-0000-0000-0000-0000000000a9';

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a9');
select tests.assert_eq(((public.admin_stats() ->> 'users')::int >= 4)::int::bigint, 1, 'el resumen cuenta usuarios');
select tests.assert_eq(((public.admin_stats() -> 'challenges' ->> 'finished')::int >= 3)::int::bigint, 1, 'el resumen cuenta retos por estado');
select tests.assert_eq((select count(*) from public.admin_list_users('beto9')), 1, 'buscar por correo');
select tests.assert_eq((select count(*) from public.admin_list_users('carlota')), 1, 'buscar por nombre');
select tests.assert_eq((select count(*) from pg_proc p, unnest(p.proargnames) a
  where p.proname in ('admin_list_users', 'admin_list_challenges', 'admin_recent_actions')
    and a ~ 'weight|kg|photo|measure|habit'), 0, 'las listas no traen datos de salud');
select tests.assert_fails($q$select public.admin_set_suspended('00000000-0000-0000-0000-0000000000a9', true)$q$, 'no se suspende a sí mismo');
select tests.assert_fails($q$select public.admin_set_superadmin('00000000-0000-0000-0000-0000000000a9', false)$q$, 'debe quedar un superadmin');
select public.admin_set_suspended('00000000-0000-0000-0000-0000000000d9', true, 'Spam');
select public.admin_set_superadmin('00000000-0000-0000-0000-0000000000c9', true);
select tests.assert_fails($q$select public.admin_set_suspended('00000000-0000-0000-0000-0000000000c9', true)$q$, 'no se suspende a otro superadmin');
select public.admin_set_superadmin('00000000-0000-0000-0000-0000000000c9', false);
select public.admin_update_settings('Mantenimiento el domingo', 'Maintenance on Sunday', 'warning', false);
select tests.assert_eq((select count(*) from public.admin_recent_actions()), 4, 'la bitácora guarda las acciones');
commit;
select tests.assert_eq((select count(*) from auth.users where id = '00000000-0000-0000-0000-0000000000d9' and banned_until = 'infinity'), 1,
  'suspender bloquea el inicio de sesión');
select tests.assert_eq((select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000c9' and is_superadmin), 0,
  'se puede quitar el rol');

begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b9');
select tests.assert_fails($q$select public.create_challenge('Nuevo', public.challenge_today('UTC') + 1, public.challenge_today('UTC') + 30, 'UTC')$q$,
  'con la creación pausada nadie crea retos');
select tests.assert_eq((select count(*) from public.app_settings where announcement_level = 'warning'), 1, 'el aviso general se ve');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a9');
insert into ctx values ('c2', public.create_challenge('Del superadmin', public.challenge_today('UTC') + 1, public.challenge_today('UTC') + 30, 'UTC')::text);
insert into ctx values ('code2', public.get_invite_code((select v::uuid from ctx where k = 'c2')));
select tests.assert_eq((select count(*) from public.admin_list_challenges('superadmin')), 1, 'buscar retos');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b9');
select * from public.join_challenge((select v from ctx where k = 'code2'));
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000b9');
select tests.assert_fails($q$select public.admin_cancel_challenge((select v::uuid from ctx where k = 'c2'), 'x')$q$, 'solo el superadmin modera');
commit;
begin;
select tests.act_as('00000000-0000-0000-0000-0000000000a9');
select public.admin_cancel_challenge((select v::uuid from ctx where k = 'c2'), 'Contenido no permitido');
select public.admin_set_suspended('00000000-0000-0000-0000-0000000000d9', false);
select public.admin_update_settings('', '', 'info', true);
commit;
select tests.assert_eq((select count(*) from public.challenges where id = (select v::uuid from ctx where k = 'c2') and status = 'cancelled'), 1,
  'el superadmin cancela un reto');
select tests.assert_eq((select count(*) from public.notifications where type = 'challenge_cancelled'
  and user_id = '00000000-0000-0000-0000-0000000000b9'), 1, 'los participantes reciben aviso de la cancelación');
select tests.assert_eq((select count(*) from auth.users where id = '00000000-0000-0000-0000-0000000000d9' and banned_until is null), 1,
  'reactivar quita el bloqueo');

drop schema tests cascade;
