-- Fase 9: insignias avanzadas y panel de superadministrador.
-- El superadministrador administra usuarios, retos y la configuración general,
-- pero nunca ve datos de salud (pesos, medidas, fotos, hábitos): solo cuentas y conteos.

-- ---------------------------------------------------------------------------
-- Insignias avanzadas
-- ---------------------------------------------------------------------------

insert into public.achievements (code, icon, points, sort_order) values
  ('early_bird', 'sunny-outline', 0, 15),
  ('streak_7', 'flash-outline', 0, 25),
  ('habit_streak_7', 'leaf-outline', 0, 32),
  ('habit_streak_30', 'ribbon-outline', 0, 34),
  ('comeback', 'refresh-outline', 0, 36),
  ('points_500', 'star-outline', 0, 55),
  ('points_1000', 'sparkles-outline', 0, 56),
  ('podium', 'podium-outline', 0, 65),
  ('veteran', 'medal-outline', 0, 80)
on conflict (code) do nothing;

-- Racha más larga de días seguidos con registro de peso de un miembro.
create or replace function public.member_weight_streak(p_member_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(n), 0)::integer
  from (
    select count(*) as n
    from (
      select x.local_day - (row_number() over (order by x.local_day))::integer as grp
      from (select distinct local_day from public.weight_records
             where member_id = p_member_id and deleted_at is null) x
    ) g
    group by g.grp
  ) s;
$$;
revoke execute on function public.member_weight_streak(uuid) from public, anon, authenticated;

create or replace function public.recalculate_member_scoring(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.challenge_members;
  v_c public.challenges;
  v_g public.participant_goals;
  v_from date;
  v_desired jsonb;
  v_total integer;
  v_streak integer;
  v_hs record;
  v_comeback boolean;
  r record;
begin
  select * into v_m from public.challenge_members where id = p_member_id;
  if v_m.id is null then
    return;
  end if;
  select * into v_c from public.challenges where id = v_m.challenge_id;
  if v_c.id is null or v_c.status = 'cancelled' then
    return;
  end if;
  select * into v_g from public.participant_goals where member_id = p_member_id;
  v_from := greatest(v_c.start_date, (v_m.joined_at at time zone v_c.timezone)::date);

  with recs as (
    select w.local_day, w.weight_kg,
           case when v_g.id is null then 0
                else least(100, greatest(0, (v_g.start_weight_kg - w.weight_kg)
                                            / nullif(v_g.start_weight_kg - v_g.target_weight_kg, 0) * 100))
           end as pct
    from public.weight_records w
    where w.member_id = p_member_id and w.deleted_at is null
  ),
  days as (select distinct local_day from recs),
  weeks as (
    select date_trunc('week', d.local_day::timestamp)::date as week_start, min(d.local_day) as first_day,
           count(*) as logged
    from days d group by 1
  ),
  required as (
    select wk.first_day, wk.logged,
           (least(wk.week_start + 6, v_c.end_date) - greatest(wk.week_start, v_from) + 1) as needed,
           least(wk.week_start + 6, v_c.end_date) as last_day
    from weeks wk
  ),
  desired(reason, local_day, points, source_id) as (
    select 'weight_log', d.local_day, coalesce((v_c.points_config ->> 'weightLog')::integer, 0), null::uuid
      from days d where v_c.log_frequency = 'daily'
    union all
    select 'weight_log', q.first_day, coalesce((v_c.points_config ->> 'weightLog')::integer, 0), null::uuid
      from required q where v_c.log_frequency = 'weekly'
    union all
    select 'week_completed', q.last_day, coalesce((v_c.points_config ->> 'weekCompleted')::integer, 0), null::uuid
      from required q
     where v_c.log_frequency = 'daily' and q.needed >= 3 and q.logged >= q.needed
    union all
    select 'week_completed', d.local_day, coalesce((v_c.points_config ->> 'weekCompleted')::integer, 0), null::uuid
      from days d
     where v_c.log_frequency = 'weekly' and extract(isodow from d.local_day) = v_c.weigh_in_weekday
    union all
    select 'milestone', min(r2.local_day), coalesce((v_c.points_config ->> 'milestoneHalfway')::integer, 0), null::uuid
      from recs r2 where r2.pct >= 50 having count(*) > 0
    union all
    select 'goal_reached', min(r3.local_day), coalesce((v_c.points_config ->> 'goalReached')::integer, 0), null::uuid
      from recs r3 where r3.pct >= 100 having count(*) > 0
    union all
    -- Fase 7: un hábito del reto cumplido = puntos una vez por hábito y día, dentro del reto.
    select 'habit', hr.local_day, coalesce((v_c.points_config ->> 'habitCompleted')::integer, 0), hr.habit_id
      from public.habit_records hr join public.habits h on h.id = hr.habit_id
     where hr.member_id = p_member_id and hr.completed and h.challenge_id = v_c.id
       and hr.local_day between v_from and v_c.end_date
  )
  select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'local_day', local_day, 'points', points, 'source_id', source_id)), '[]'::jsonb)
    into v_desired
    from desired where points > 0;

  -- Quita lo que ya no corresponde (registro borrado o corregido) y agrega lo nuevo.
  delete from public.points_transactions t
   where t.member_id = p_member_id
     and t.reason in ('weight_log', 'week_completed', 'milestone', 'goal_reached', 'habit')
     and not exists (
       select 1 from jsonb_to_recordset(v_desired) as d(reason text, local_day date, points integer, source_id uuid)
        where d.reason = t.reason
          and (d.local_day = t.local_day or d.reason in ('milestone', 'goal_reached'))
          and d.source_id is not distinct from t.source_id
     );

  insert into public.points_transactions (member_id, reason, points, local_day, source_id)
  select p_member_id, d.reason, d.points, d.local_day, d.source_id
    from jsonb_to_recordset(v_desired) as d(reason text, local_day date, points integer, source_id uuid)
   where not exists (
     select 1 from public.points_transactions t
      where t.member_id = p_member_id and t.reason = d.reason
        and (t.local_day = d.local_day or d.reason in ('milestone', 'goal_reached'))
        and t.source_id is not distinct from d.source_id
   );

  select greatest(0, coalesce(sum(points), 0))::integer into v_total
    from public.points_transactions where member_id = p_member_id;

  -- updated_at cambia siempre para que Realtime avise al grupo aunque los puntos sean iguales.
  update public.challenge_members set total_points = v_total, updated_at = now() where id = p_member_id;

  -- Racha más larga de días seguidos con registro.
  select coalesce(max(n), 0) into v_streak
  from (
    select count(*) as n
    from (
      select x.local_day - (row_number() over (order by x.local_day))::integer as grp
      from (select distinct local_day from public.weight_records
             where member_id = p_member_id and deleted_at is null) x
    ) g
    group by g.grp
  ) s;

  -- Fase 9: datos para las insignias avanzadas.
  select * into v_hs from public.member_habit_stats(p_member_id);
  select exists (
    select 1 from (
      select local_day - lag(local_day) over (order by local_day) as gap
        from (select distinct local_day from public.weight_records
               where member_id = p_member_id and deleted_at is null) x
    ) g where g.gap >= case when v_c.log_frequency = 'daily' then 8 else 21 end
  ) into v_comeback;

  for r in
    with earned(code) as (
      select 'first_step' where exists (select 1 from public.weight_records where member_id = p_member_id and deleted_at is null)
      union all
      select 'week_completed' where exists (select 1 from public.points_transactions where member_id = p_member_id and reason = 'week_completed')
      union all
      select 'streak_30' where v_c.log_frequency = 'daily' and v_streak >= 30
      union all
      select 'halfway' where exists (select 1 from public.points_transactions where member_id = p_member_id and reason = 'milestone')
      union all
      select 'goal_reached' where exists (select 1 from public.points_transactions where member_id = p_member_id and reason = 'goal_reached')
      union all
      select 'streak_7' where v_c.log_frequency = 'daily' and v_streak >= 7
      union all
      select 'early_bird' where exists (select 1 from public.weight_records
                                         where member_id = p_member_id and deleted_at is null and local_day = v_c.start_date)
      union all
      select 'comeback' where v_comeback
      union all
      select 'habit_streak_7' where coalesce(v_hs.best_streak, 0) >= 7
      union all
      select 'habit_streak_30' where coalesce(v_hs.best_streak, 0) >= 30
      union all
      select 'points_500' where v_total >= 500
      union all
      select 'points_1000' where v_total >= 1000
    )
    insert into public.user_achievements (user_id, achievement_id, challenge_id)
    select v_m.user_id, a.id, v_c.id
      from earned e join public.achievements a on a.code = e.code
    on conflict on constraint user_achievements_unique do nothing
    returning achievement_id
  loop
    insert into public.notifications (user_id, type, payload)
    select v_m.user_id, 'achievement_unlocked',
           jsonb_build_object('code', a.code, 'icon', a.icon, 'challengeId', v_c.id, 'challengeName', v_c.name)
      from public.achievements a where a.id = r.achievement_id;
  end loop;
end;
$$;

-- Cierre del reto: además del campeón y la constancia, podio (lugares 1 a 3) y veterano (3 retos terminados).
create or replace function public.finalize_challenge_ranking(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.challenges;
  v_count integer;
  v_veteran uuid;
  r record;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  if v_c.id is null or v_c.status <> 'finished' then
    return;
  end if;
  select count(*) into v_count from public.challenge_members where challenge_id = p_challenge_id and status = 'active';
  select id into v_veteran from public.achievements where code = 'veteran';

  perform set_config('retofit.internal', 'on', true);
  for r in select * from public.compute_challenge_ranking(p_challenge_id) loop
    update public.challenge_members set final_rank = r.rank where id = r.member_id and final_rank is null;

    insert into public.user_achievements (user_id, achievement_id, challenge_id)
    select m.user_id, a.id, p_challenge_id
      from public.challenge_members m, public.achievements a
     where m.id = r.member_id
       and ((a.code = 'challenge_champion' and r.rank = 1 and (r.progress_percent > 0 or r.total_points > 0))
            or (a.code = 'podium' and r.rank <= 3 and (r.progress_percent > 0 or r.total_points > 0))
            or (a.code = 'team_player' and r.consistency_percent >= 80))
    on conflict on constraint user_achievements_unique do nothing;

    insert into public.notifications (user_id, type, payload)
    select m.user_id, 'challenge_finished',
           jsonb_build_object('challengeId', v_c.id, 'challengeName', v_c.name, 'rank', r.rank, 'participants', v_count)
      from public.challenge_members m where m.id = r.member_id;

    -- Veterano: insignia general (sin reto) al terminar 3 retos.
    insert into public.user_achievements (user_id, achievement_id, challenge_id)
    select m.user_id, v_veteran, null
      from public.challenge_members m
     where m.id = r.member_id and v_veteran is not null
       and (select count(*) from public.challenge_members x
             where x.user_id = m.user_id and x.final_rank is not null) >= 3
    on conflict on constraint user_achievements_unique do nothing;
    if found then
      insert into public.notifications (user_id, type, payload)
      select m.user_id, 'achievement_unlocked', jsonb_build_object('code', 'veteran', 'icon', 'medal-outline')
        from public.challenge_members m where m.id = r.member_id;
    end if;
  end loop;

  perform public.evaluate_challenge_rewards(p_challenge_id);
end;
$$;

-- Avance hacia las insignias que dependen de un número (lo mejor de todos tus retos).
create or replace function public.get_my_badge_progress()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_out jsonb;
begin
  select jsonb_build_object(
    'weightStreak', coalesce(max(public.member_weight_streak(m.id)) filter (where c.log_frequency = 'daily'), 0),
    'habitStreak', coalesce(max((select s.best_streak from public.member_habit_stats(m.id) s)), 0),
    'points', coalesce(max(m.total_points), 0),
    'finishedChallenges', count(*) filter (where m.final_rank is not null)
  ) into v_out
  from public.challenge_members m join public.challenges c on c.id = m.challenge_id
  where m.user_id = v_uid and m.status in ('active', 'left');
  return v_out;
end;
$$;
revoke execute on function public.get_my_badge_progress() from public, anon;
grant execute on function public.get_my_badge_progress() to authenticated;

-- ---------------------------------------------------------------------------
-- Superadministrador
-- ---------------------------------------------------------------------------

-- Cuentas suspendidas: solo las cambia un superadmin (no están en el grant de update de profiles).
alter table public.profiles
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_reason text check (suspended_reason is null or char_length(suspended_reason) <= 300);

-- Configuración general: una sola fila. Todos la leen; solo el superadmin la cambia (con admin_update_settings).
create table if not exists public.app_settings (
  id                        uuid primary key default '00000000-0000-0000-0000-000000000001'
                            check (id = '00000000-0000-0000-0000-000000000001'),
  announcement_es           text not null default '' check (char_length(announcement_es) <= 500),
  announcement_en           text not null default '' check (char_length(announcement_en) <= 500),
  announcement_level        text not null default 'info' check (announcement_level in ('info', 'warning')),
  allow_challenge_creation  boolean not null default true,
  updated_by                uuid references public.profiles (id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
insert into public.app_settings (id) values ('00000000-0000-0000-0000-000000000001') on conflict do nothing;

alter table public.app_settings enable row level security;
alter table public.app_settings force row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
drop policy if exists app_settings_select_all on public.app_settings;
create policy app_settings_select_all on public.app_settings for select to authenticated using (true);

create or replace function public.require_superadmin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
begin
  if not public.is_superadmin() then
    raise exception 'Solo un superadministrador puede hacer esto' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;
revoke execute on function public.require_superadmin() from public, anon, authenticated;

-- Si el superadmin pausa la creación de retos, nadie más puede crear uno.
create or replace function public.check_challenge_creation_allowed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select allow_challenge_creation from public.app_settings limit 1), true)
     and not public.is_superadmin() then
    raise exception 'La creación de retos está pausada por el momento' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists challenges_check_creation on public.challenges;
create trigger challenges_check_creation
  before insert on public.challenges
  for each row execute function public.check_challenge_creation_allowed();

-- Bitácora de acciones del superadmin (sin datos de salud).
create or replace function public.log_admin_action(p_table text, p_record uuid, p_subject uuid, p_challenge uuid, p_data jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, subject_user_id, challenge_id, table_name, record_id, action, new_data)
  values (auth.uid(), p_subject, p_challenge, p_table, p_record, 'update', p_data);
$$;
revoke execute on function public.log_admin_action(text, uuid, uuid, uuid, jsonb) from public, anon, authenticated;

-- Resumen: solo conteos.
create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_superadmin();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'newUsers7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'newUsers30d', (select count(*) from public.profiles where created_at >= now() - interval '30 days'),
    'activeUsers7d', (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'suspendedUsers', (select count(*) from public.profiles where suspended_at is not null),
    'superadmins', (select count(*) from public.profiles where is_superadmin),
    'challenges', jsonb_build_object(
      'pending', (select count(*) from public.challenges where status = 'pending'),
      'active', (select count(*) from public.challenges where status = 'active'),
      'finished', (select count(*) from public.challenges where status = 'finished'),
      'cancelled', (select count(*) from public.challenges where status = 'cancelled')),
    'activeMembers', (select count(*) from public.challenge_members where status = 'active'),
    'logs7d', (select count(*) from public.weight_records where created_at >= now() - interval '7 days')
              + (select count(*) from public.habit_records where created_at >= now() - interval '7 days')
  );
end;
$$;

create or replace function public.admin_list_users(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  display_name text,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  challenges integer,
  is_superadmin boolean,
  suspended_at timestamptz,
  suspended_reason text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_superadmin();
  return query
  select p.id, p.display_name, u.email::text, p.created_at, u.last_sign_in_at,
         (select count(*)::integer from public.challenge_members m where m.user_id = p.id and m.status = 'active'),
         p.is_superadmin, p.suspended_at, p.suspended_reason,
         count(*) over ()
    from public.profiles p join auth.users u on u.id = p.id
   where v_q is null or p.display_name ilike '%' || v_q || '%' or u.email ilike '%' || v_q || '%'
   order by p.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.admin_set_superadmin(p_user uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_superadmin();
begin
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Usuario no encontrado' using errcode = 'P0002';
  end if;
  if not p_value and (select count(*) from public.profiles where is_superadmin and id <> p_user) = 0 then
    raise exception 'Debe quedar al menos un superadministrador' using errcode = '22023';
  end if;
  if p_value and exists (select 1 from public.profiles where id = p_user and suspended_at is not null) then
    raise exception 'No se puede dar el rol a una cuenta suspendida' using errcode = '22023';
  end if;
  update public.profiles set is_superadmin = p_value, updated_at = now() where id = p_user and is_superadmin is distinct from p_value;
  if found then
    perform public.log_admin_action('profiles', p_user, p_user, null,
      jsonb_build_object('adminAction', case when p_value then 'grant_superadmin' else 'revoke_superadmin' end));
  end if;
end;
$$;

-- Suspender: bloquea el inicio de sesión (banned_until) y cierra sus sesiones. No borra datos.
create or replace function public.admin_set_suspended(p_user uuid, p_suspended boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_superadmin();
begin
  if p_user = v_uid then
    raise exception 'No puedes suspender tu propia cuenta' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Usuario no encontrado' using errcode = 'P0002';
  end if;
  if p_suspended and exists (select 1 from public.profiles where id = p_user and is_superadmin) then
    raise exception 'Primero quita el rol de superadministrador' using errcode = '22023';
  end if;
  if p_suspended then
    update public.profiles set suspended_at = coalesce(suspended_at, now()),
           suspended_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), ''), updated_at = now()
     where id = p_user;
    update auth.users set banned_until = 'infinity' where id = p_user;
    delete from auth.sessions where user_id = p_user;
  else
    update public.profiles set suspended_at = null, suspended_reason = null, updated_at = now() where id = p_user;
    update auth.users set banned_until = null where id = p_user;
  end if;
  perform public.log_admin_action('profiles', p_user, p_user, null,
    jsonb_build_object('adminAction', case when p_suspended then 'suspend' else 'unsuspend' end));
end;
$$;

create or replace function public.admin_list_challenges(p_search text default null, p_status text default null,
  p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  name text,
  status text,
  start_date date,
  end_date date,
  timezone text,
  members integer,
  owner_name text,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_superadmin();
  return query
  select c.id, c.name, c.status, c.start_date, c.end_date, c.timezone,
         (select count(*)::integer from public.challenge_members m where m.challenge_id = c.id and m.status = 'active'),
         (select p.display_name from public.profiles p where p.id = c.owner_id),
         c.created_at, count(*) over ()
    from public.challenges c
   where (v_q is null or c.name ilike '%' || v_q || '%')
     and (p_status is null or c.status = p_status)
   order by c.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Moderación: cancelar un reto que no cumple las reglas. Avisa a sus participantes.
create or replace function public.admin_cancel_challenge(p_challenge_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.challenges;
begin
  perform public.require_superadmin();
  select * into v_c from public.challenges where id = p_challenge_id;
  if v_c.id is null then
    raise exception 'Reto no encontrado' using errcode = 'P0002';
  end if;
  if v_c.status not in ('pending', 'active') then
    raise exception 'Solo se puede cancelar un reto pendiente o activo' using errcode = '22023';
  end if;
  perform set_config('retofit.internal', 'on', true);
  update public.challenges set status = 'cancelled', finished_at = now() where id = p_challenge_id;
  update public.challenge_invitations set is_active = false where challenge_id = p_challenge_id;
  perform set_config('retofit.internal', 'off', true);
  insert into public.notifications (user_id, type, payload)
  select m.user_id, 'challenge_cancelled',
         jsonb_build_object('challengeId', v_c.id, 'challengeName', v_c.name,
                            'reason', nullif(left(btrim(coalesce(p_reason, '')), 300), ''))
    from public.challenge_members m where m.challenge_id = p_challenge_id and m.status = 'active';
  perform public.log_admin_action('challenges', p_challenge_id, null, p_challenge_id,
    jsonb_build_object('adminAction', 'cancel_challenge', 'reason', nullif(left(btrim(coalesce(p_reason, '')), 300), '')));
end;
$$;

create or replace function public.admin_update_settings(p_announcement_es text, p_announcement_en text,
  p_announcement_level text, p_allow_challenge_creation boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_superadmin();
begin
  if coalesce(p_announcement_level, 'info') not in ('info', 'warning') then
    raise exception 'Nivel de aviso inválido' using errcode = '22023';
  end if;
  if char_length(coalesce(p_announcement_es, '')) > 500 or char_length(coalesce(p_announcement_en, '')) > 500 then
    raise exception 'El aviso puede tener máximo 500 caracteres' using errcode = '22023';
  end if;
  update public.app_settings
     set announcement_es = btrim(coalesce(p_announcement_es, '')),
         announcement_en = btrim(coalesce(p_announcement_en, '')),
         announcement_level = coalesce(p_announcement_level, 'info'),
         allow_challenge_creation = coalesce(p_allow_challenge_creation, true),
         updated_by = v_uid, updated_at = now()
   where id = '00000000-0000-0000-0000-000000000001';
  perform public.log_admin_action('app_settings', '00000000-0000-0000-0000-000000000001', null, null,
    jsonb_build_object('adminAction', 'update_settings', 'allowChallengeCreation', coalesce(p_allow_challenge_creation, true)));
end;
$$;

create or replace function public.admin_recent_actions(p_limit integer default 30)
returns table (id uuid, created_at timestamptz, actor_name text, subject_name text, challenge_name text, action text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_superadmin();
  return query
  select l.id, l.created_at,
         (select p.display_name from public.profiles p where p.id = l.actor_id),
         (select p.display_name from public.profiles p where p.id = l.subject_user_id),
         (select c.name from public.challenges c where c.id = l.challenge_id),
         l.new_data ->> 'adminAction', l.new_data ->> 'reason'
    from public.audit_logs l
   where l.new_data ? 'adminAction'
   order by l.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;

revoke execute on function
  public.admin_stats(),
  public.admin_list_users(text, integer, integer),
  public.admin_set_superadmin(uuid, boolean),
  public.admin_set_suspended(uuid, boolean, text),
  public.admin_list_challenges(text, text, integer, integer),
  public.admin_cancel_challenge(uuid, text),
  public.admin_update_settings(text, text, text, boolean),
  public.admin_recent_actions(integer)
from public, anon;
grant execute on function
  public.admin_stats(),
  public.admin_list_users(text, integer, integer),
  public.admin_set_superadmin(uuid, boolean),
  public.admin_set_suspended(uuid, boolean, text),
  public.admin_list_challenges(text, text, integer, integer),
  public.admin_cancel_challenge(uuid, text),
  public.admin_update_settings(text, text, text, boolean),
  public.admin_recent_actions(integer)
to authenticated;

-- El rol de superadmin solo lo cambia otro superadmin, o una conexión directa a la base
-- (SQL Editor del panel de Supabase, sin sesión de la app). Así se nombra al primero.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.is_superadmin is distinct from old.is_superadmin
      or new.suspended_at is distinct from old.suspended_at
      or new.suspended_reason is distinct from old.suspended_reason)
     and coalesce(auth.role(), '') not in ('service_role', '')
     and not public.is_superadmin() then
    raise exception 'No autorizado para cambiar el rol de superadministrador' using errcode = '42501';
  end if;
  return new;
end;
$$;
