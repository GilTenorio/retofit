-- RetoFit · Fase 7: hábitos, medidas corporales, agua y actividad.
--  * Hábitos del reto (los define el admin; dan puntos) y hábitos personales (solo para ti, sin puntos).
--  * set_habit_done marca un hábito de hoy o de los 2 días anteriores (mismo criterio que la ventana de 48 h).
--  * daily_activity: agua, pasos y minutos activos por persona y día (privado, no depende del reto).
--  * Racha = días seguidos con al menos un hábito del reto cumplido. Premios nuevos: habits_count y streak.
--  * Las medidas corporales ya existían (RLS de la fase 1); la app las usa directo.

-- ---------------------------------------------------------------------------
-- Agua y actividad (por persona y día)
-- ---------------------------------------------------------------------------

create table public.daily_activity (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  local_day       date not null,
  water_ml        integer check (water_ml is null or water_ml between 0 and 10000),
  steps           integer check (steps is null or steps between 0 and 100000),
  active_minutes  integer check (active_minutes is null or active_minutes between 0 and 1440),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint daily_activity_unique unique (user_id, local_day)
);

create trigger daily_activity_set_updated_at before update on public.daily_activity
  for each row execute function public.set_updated_at();

alter table public.daily_activity enable row level security;
alter table public.daily_activity force row level security;
revoke all on public.daily_activity from anon, authenticated;
grant select on public.daily_activity to authenticated;
-- Solo tú ves tu agua y actividad; se escribe con log_daily_activity().
create policy daily_activity_select_own on public.daily_activity
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Los hábitos y sus registros ahora se escriben solo con funciones (validan día, reto y límites).
revoke insert, update on public.habits from authenticated;
revoke insert, update on public.habit_records from authenticated;

create index habit_records_habit_idx on public.habit_records (habit_id);

-- ---------------------------------------------------------------------------
-- Estadísticas de hábitos de un participante
-- ---------------------------------------------------------------------------

create or replace function public.member_habit_stats(p_member_id uuid)
returns table (habits_done integer, best_streak integer, current_streak integer)
language sql
stable
security definer
set search_path = ''
as $$
  with mc as (
    select m.id, c.id as challenge_id, c.timezone, c.start_date, c.end_date
      from public.challenge_members m join public.challenges c on c.id = m.challenge_id
     where m.id = p_member_id
  ),
  done as (
    select hr.local_day
      from public.habit_records hr
      join public.habits h on h.id = hr.habit_id
      join mc on mc.challenge_id = h.challenge_id
     where hr.member_id = p_member_id and hr.completed
       and hr.local_day between mc.start_date and mc.end_date
  ),
  days as (select distinct local_day from done),
  runs as (
    select min(local_day) as first_day, max(local_day) as last_day, count(*)::integer as n
      from (select local_day, local_day - (row_number() over (order by local_day))::integer as grp from days) g
     group by grp
  )
  select
    (select count(*)::integer from done),
    coalesce((select max(n) from runs), 0),
    -- La racha sigue viva si el último día con hábito es hoy o ayer.
    coalesce((select r.n from runs r, mc
               where r.last_day >= least(public.challenge_today(mc.timezone), mc.end_date) - 1
               order by r.last_day desc limit 1), 0);
$$;

-- Puntos: ahora también por hábitos del reto (reason 'habit', una vez por hábito y día).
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


-- ---------------------------------------------------------------------------
-- Premios: dos condiciones nuevas
-- ---------------------------------------------------------------------------

drop function if exists public.reward_condition_met(text, jsonb, numeric, integer, integer, text);

create or replace function public.reward_condition_met(
  p_condition_type text,
  p_params jsonb,
  p_progress numeric,
  p_points integer,
  p_final_rank integer,
  p_challenge_status text,
  p_habits_done integer default 0,
  p_best_streak integer default 0
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_condition_type
    when 'goal_reached' then coalesce(p_progress, 0) >= 100
    when 'progress_percent' then coalesce(p_progress, 0) >= (p_params ->> 'percent')::numeric
    when 'points_total' then coalesce(p_points, 0) >= (p_params ->> 'points')::integer
    when 'rank_position' then p_challenge_status = 'finished' and coalesce(p_final_rank = (p_params ->> 'position')::integer, false)
    when 'habits_count' then coalesce(p_habits_done, 0) >= (p_params ->> 'count')::integer
    when 'streak' then coalesce(p_best_streak, 0) >= (p_params ->> 'days')::integer
    else false
  end;
$$;

create or replace function public.evaluate_member_rewards(p_member_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.challenge_members;
  v_c public.challenges;
  v_progress numeric;
  v_points integer;
  v_habits integer;
  v_streak integer;
  v_count integer;
  v_id uuid;
  v_new integer := 0;
  rw record;
begin
  select * into v_m from public.challenge_members where id = p_member_id;
  if v_m.id is null or v_m.status <> 'active' then
    return 0;
  end if;
  select * into v_c from public.challenges where id = v_m.challenge_id;
  if v_c.status not in ('active', 'finished') then
    return 0;
  end if;
  if not exists (select 1 from public.rewards r where r.challenge_id = v_c.id) then
    return 0;
  end if;
  select x.progress_percent, x.total_points into v_progress, v_points
    from public.compute_challenge_ranking(v_c.id) x where x.member_id = p_member_id;
  select s.habits_done, s.best_streak into v_habits, v_streak from public.member_habit_stats(p_member_id) s;

  for rw in
    select r.id, r.quantity, rr.condition_type, rr.params
      from public.rewards r
      join public.reward_rules rr on rr.reward_id = r.id
     where r.challenge_id = v_c.id
       and rr.condition_type <> 'manual'
       and (r.eligible_member_ids is null or p_member_id = any (r.eligible_member_ids))
       and not exists (select 1 from public.reward_assignments a where a.reward_id = r.id and a.member_id = p_member_id)
     order by r.created_at, r.id
  loop
    continue when not public.reward_condition_met(rw.condition_type, rw.params, v_progress,
                                                  v_points, v_m.final_rank, v_c.status, v_habits, v_streak);
    -- Bloquea la recompensa para respetar la cantidad disponible con registros simultáneos.
    perform 1 from public.rewards where id = rw.id for update;
    select count(*) into v_count from public.reward_assignments where reward_id = rw.id;
    continue when v_count >= rw.quantity;

    v_id := null;
    insert into public.reward_assignments (reward_id, member_id, status, earned_at)
    values (rw.id, p_member_id, 'earned', now())
    on conflict on constraint reward_assignments_unique do nothing
    returning id into v_id;
    if v_id is not null then
      perform public.notify_reward_earned(v_id);
      v_new := v_new + 1;
    end if;
  end loop;
  return v_new;
end;
$$;

create or replace function public.save_reward(
  p_challenge_id uuid,
  p_reward_id uuid,
  p_name text,
  p_description text,
  p_type text,
  p_icon text,
  p_monetary_value numeric,
  p_currency text,
  p_quantity integer,
  p_delivery_date date,
  p_condition_type text,
  p_params jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_c public.challenges;
  v_r public.rewards;
  v_params jsonb;
  v_n numeric;
  v_assigned integer := 0;
  v_rule uuid;
  v_id uuid;
begin
  perform public.refresh_challenge_statuses(p_challenge_id);
  select * into v_c from public.challenges where id = p_challenge_id;
  if v_c.id is null or not public.is_challenge_admin(p_challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_c.status = 'cancelled' then
    raise exception 'Este reto ya no acepta cambios' using errcode = '42501';
  end if;

  if p_reward_id is not null then
    select * into v_r from public.rewards where id = p_reward_id and challenge_id = p_challenge_id for update;
    if v_r.id is null then
      raise exception 'Recompensa no encontrada' using errcode = 'P0002';
    end if;
    select count(*) into v_assigned from public.reward_assignments where reward_id = p_reward_id;
  end if;

  if p_quantity is null or p_quantity not between 1 and 1000 then
    raise exception 'Cantidad inválida' using errcode = '22023';
  end if;
  if p_quantity < v_assigned then
    raise exception 'Ya hay % ganadores; la cantidad no puede ser menor', v_assigned using errcode = '22023';
  end if;

  -- Valida y normaliza los parámetros de la condición.
  p_params := coalesce(p_params, '{}'::jsonb);
  begin
    case p_condition_type
      when 'goal_reached', 'manual' then
        v_params := '{}'::jsonb;
      when 'rank_position' then
        v_n := (p_params ->> 'position')::numeric;
        if v_n is null or v_n <> trunc(v_n) or v_n not between 1 and 100 then
          raise exception 'Posición inválida' using errcode = '22023';
        end if;
        v_params := jsonb_build_object('position', v_n::integer);
      when 'progress_percent' then
        v_n := (p_params ->> 'percent')::numeric;
        if v_n is null or v_n <> trunc(v_n) or v_n not between 1 and 100 then
          raise exception 'Porcentaje inválido' using errcode = '22023';
        end if;
        v_params := jsonb_build_object('percent', v_n::integer);
      when 'points_total' then
        v_n := (p_params ->> 'points')::numeric;
        if v_n is null or v_n <> trunc(v_n) or v_n not between 1 and 100000 then
          raise exception 'Puntos inválidos' using errcode = '22023';
        end if;
        v_params := jsonb_build_object('points', v_n::integer);
      when 'habits_count' then
        v_n := (p_params ->> 'count')::numeric;
        if v_n is null or v_n <> trunc(v_n) or v_n not between 1 and 10000 then
          raise exception 'Cantidad de hábitos inválida' using errcode = '22023';
        end if;
        v_params := jsonb_build_object('count', v_n::integer);
      when 'streak' then
        v_n := (p_params ->> 'days')::numeric;
        if v_n is null or v_n <> trunc(v_n) or v_n not between 2 and 365 then
          raise exception 'Racha inválida' using errcode = '22023';
        end if;
        v_params := jsonb_build_object('days', v_n::integer);
      else
        raise exception 'Condición no soportada' using errcode = '22023';
    end case;
  exception when invalid_text_representation then
    raise exception 'Parámetros de la condición inválidos' using errcode = '22023';
  end;

  if p_reward_id is null then
    insert into public.rewards (challenge_id, name, description, icon, type, monetary_value, currency,
                                quantity, delivery_date, created_by)
    values (p_challenge_id, btrim(p_name), coalesce(btrim(p_description), ''),
            coalesce(nullif(btrim(p_icon), ''), 'gift-outline'),
            p_type, round(p_monetary_value, 2), coalesce(nullif(upper(btrim(p_currency)), ''), 'MXN'),
            p_quantity, p_delivery_date, v_uid)
    returning id into v_id;
  else
    update public.rewards
       set name = btrim(p_name),
           description = coalesce(btrim(p_description), ''),
           icon = coalesce(nullif(btrim(p_icon), ''), 'gift-outline'),
           type = p_type,
           monetary_value = round(p_monetary_value, 2),
           currency = coalesce(nullif(upper(btrim(p_currency)), ''), 'MXN'),
           quantity = p_quantity,
           delivery_date = p_delivery_date,
           updated_at = now()
     where id = p_reward_id;
    v_id := p_reward_id;
  end if;

  -- Una sola condición por recompensa.
  select id into v_rule from public.reward_rules where reward_id = v_id order by created_at limit 1;
  if v_rule is null then
    insert into public.reward_rules (reward_id, condition_type, params) values (v_id, p_condition_type, v_params);
  else
    update public.reward_rules
       set condition_type = p_condition_type, params = v_params, updated_at = now()
     where id = v_rule;
  end if;

  perform public.evaluate_challenge_rewards(p_challenge_id);
  return v_id;
end;
$$;

create or replace function public.list_challenge_rewards(p_challenge_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_c public.challenges;
  v_admin boolean;
  v_me public.challenge_members;
  v_progress numeric;
  v_points integer;
  v_rank integer;
  v_hs record;
  v_result jsonb;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  v_admin := public.is_challenge_admin(p_challenge_id);
  if v_c.id is null or not (public.is_challenge_member(p_challenge_id) or v_admin) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select * into v_me from public.challenge_members
   where challenge_id = p_challenge_id and user_id = v_uid and status = 'active';
  select x.progress_percent, x.total_points, x.rank into v_progress, v_points, v_rank
    from public.compute_challenge_ranking(p_challenge_id) x where x.member_id = v_me.id;
  select * into v_hs from public.member_habit_stats(v_me.id);

  select jsonb_build_object(
    'challengeId', v_c.id,
    'challengeName', v_c.name,
    'status', v_c.status,
    'isAdmin', v_admin,
    'me', case when v_me.id is not null then jsonb_build_object(
      'memberId', v_me.id,
      'progressPercent', coalesce(v_progress, 0),
      'totalPoints', coalesce(v_points, 0),
      'rank', v_rank,
      'finalRank', v_me.final_rank,
      'hasGoal', exists (select 1 from public.participant_goals g where g.member_id = v_me.id),
      'habitsDone', coalesce(v_hs.habits_done, 0),
      'bestStreak', coalesce(v_hs.best_streak, 0),
      'currentStreak', coalesce(v_hs.current_streak, 0)) end,
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'description', r.description, 'icon', r.icon, 'type', r.type,
        'monetaryValue', r.monetary_value, 'currency', r.currency, 'quantity', r.quantity,
        'deliveryDate', r.delivery_date,
        'conditionType', coalesce(rr.condition_type, 'manual'),
        'params', coalesce(rr.params, '{}'::jsonb),
        'winners', coalesce((
          select jsonb_agg(jsonb_build_object(
            'assignmentId', a.id, 'memberId', a.member_id, 'displayName', p.display_name,
            'avatarUrl', p.avatar_url, 'isMe', m.user_id = v_uid, 'status', a.status,
            'earnedAt', a.earned_at, 'deliveredAt', a.delivered_at,
            'manual', a.assigned_by is not null, 'note', a.note)
            order by a.earned_at, a.created_at)
          from public.reward_assignments a
          join public.challenge_members m on m.id = a.member_id
          join public.profiles p on p.id = m.user_id
          where a.reward_id = r.id
        ), '[]'::jsonb))
        order by r.created_at, r.id)
      from public.rewards r
      left join lateral (
        select x.condition_type, x.params from public.reward_rules x
         where x.reward_id = r.id order by x.created_at limit 1
      ) rr on true
      where r.challenge_id = p_challenge_id
    ), '[]'::jsonb),
    'members', case when v_admin then coalesce((
      select jsonb_agg(jsonb_build_object('memberId', m.id, 'displayName', p.display_name) order by p.display_name)
        from public.challenge_members m join public.profiles p on p.id = m.user_id
       where m.challenge_id = p_challenge_id and m.status = 'active'
    ), '[]'::jsonb) end
  ) into v_result;
  return v_result;
end;
$$;

-- Exportar: agrega hábitos personales y actividad diaria.
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_result jsonb;
begin
  select jsonb_build_object(
    'format', 'retofit-export',
    'version', 2,
    'exportedAt', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'createdAt', u.created_at)
                  from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(p) - 'is_superadmin' from public.profiles p where p.id = v_uid),
    'challenges', coalesce((
      select jsonb_agg(jsonb_build_object(
        'challenge', jsonb_build_object('id', c.id, 'name', c.name, 'startDate', c.start_date, 'endDate', c.end_date,
                                        'status', c.status, 'timezone', c.timezone),
        'membership', to_jsonb(m),
        'goal', (select to_jsonb(g) from public.participant_goals g where g.member_id = m.id),
        'weightRecords', coalesce((select jsonb_agg(to_jsonb(w) order by w.recorded_at)
                                     from public.weight_records w where w.member_id = m.id), '[]'::jsonb),
        'bodyMeasurements', coalesce((select jsonb_agg(to_jsonb(b) order by b.measured_at)
                                        from public.body_measurements b where b.member_id = m.id), '[]'::jsonb),
        'personalHabits', coalesce((select jsonb_agg(to_jsonb(ph) order by ph.created_at)
                                      from public.habits ph where ph.member_id = m.id), '[]'::jsonb),
        'habitRecords', coalesce((select jsonb_agg(jsonb_build_object('habit', hh.name, 'day', h.local_day, 'completed', h.completed)
                                                   order by h.local_day)
                                    from public.habit_records h join public.habits hh on hh.id = h.habit_id
                                   where h.member_id = m.id), '[]'::jsonb),
        'points', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at)
                              from public.points_transactions t where t.member_id = m.id), '[]'::jsonb),
        'rewards', coalesce((select jsonb_agg(jsonb_build_object('reward', r.name, 'type', r.type, 'status', a.status,
                                                                 'earnedAt', a.earned_at, 'deliveredAt', a.delivered_at))
                               from public.reward_assignments a join public.rewards r on r.id = a.reward_id
                              where a.member_id = m.id), '[]'::jsonb)
      ) order by m.joined_at)
      from public.challenge_members m join public.challenges c on c.id = m.challenge_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'dailyActivity', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.local_day, 'waterMl', d.water_ml, 'steps', d.steps,
                                          'activeMinutes', d.active_minutes) order by d.local_day)
        from public.daily_activity d where d.user_id = v_uid
    ), '[]'::jsonb),
    'achievements', coalesce((
      select jsonb_agg(jsonb_build_object('code', a.code, 'challengeId', ua.challenge_id, 'unlockedAt', ua.unlocked_at)
                       order by ua.unlocked_at)
        from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id
       where ua.user_id = v_uid
    ), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(jsonb_build_object('type', n.type, 'payload', n.payload, 'readAt', n.read_at, 'createdAt', n.created_at)
                       order by n.created_at)
        from public.notifications n where n.user_id = v_uid
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Al marcar un hábito: puntos y luego premios
-- ---------------------------------------------------------------------------

create or replace function public.on_habit_record_scoring()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := coalesce(new.member_id, old.member_id);
begin
  perform public.recalculate_member_scoring(v_member);
  perform public.evaluate_member_rewards(v_member);
  return null;
end;
$$;

create trigger habit_records_scoring
  after insert or update or delete on public.habit_records
  for each row execute function public.on_habit_record_scoring();

-- ---------------------------------------------------------------------------
-- API de hábitos
-- ---------------------------------------------------------------------------

-- Crea o edita un hábito. p_personal = true: hábito solo tuyo; si no, hábito del reto (solo admins).
create or replace function public.save_habit(
  p_challenge_id uuid,
  p_habit_id uuid,
  p_name text,
  p_description text default '',
  p_icon text default null,
  p_personal boolean default false,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_c public.challenges;
  v_me public.challenge_members;
  v_h public.habits;
  v_count integer;
  v_id uuid;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  select * into v_me from public.challenge_members
   where challenge_id = p_challenge_id and user_id = v_uid and status = 'active';
  if v_c.id is null or v_me.id is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if not coalesce(p_personal, false) and v_me.role <> 'admin' then
    raise exception 'Solo un admin puede editar los hábitos del reto' using errcode = '42501';
  end if;
  if v_c.status in ('finished', 'cancelled') then
    raise exception 'Este reto ya no acepta cambios' using errcode = '42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 80 then
    raise exception 'El nombre debe tener entre 2 y 80 caracteres' using errcode = '22023';
  end if;
  if char_length(coalesce(p_description, '')) > 500 then
    raise exception 'La descripción es muy larga' using errcode = '22023';
  end if;

  if p_habit_id is not null then
    select * into v_h from public.habits where id = p_habit_id for update;
    if v_h.id is null
       or (coalesce(p_personal, false) and v_h.member_id is distinct from v_me.id)
       or (not coalesce(p_personal, false) and v_h.challenge_id is distinct from p_challenge_id) then
      raise exception 'Hábito no encontrado' using errcode = 'P0002';
    end if;
    update public.habits
       set name = btrim(p_name), description = coalesce(btrim(p_description), ''),
           icon = coalesce(nullif(btrim(p_icon), ''), icon), is_active = coalesce(p_is_active, true)
     where id = p_habit_id;
    return p_habit_id;
  end if;

  if coalesce(p_personal, false) then
    select count(*) into v_count from public.habits where member_id = v_me.id and is_active;
  else
    select count(*) into v_count from public.habits where challenge_id = p_challenge_id and is_active;
  end if;
  if v_count >= 12 then
    raise exception 'Máximo 12 hábitos activos' using errcode = '22023';
  end if;

  insert into public.habits (challenge_id, member_id, name, description, icon)
  values (case when coalesce(p_personal, false) then null else p_challenge_id end,
          case when coalesce(p_personal, false) then v_me.id end,
          btrim(p_name), coalesce(btrim(p_description), ''),
          coalesce(nullif(btrim(p_icon), ''), 'checkmark-circle-outline'))
  returning id into v_id;
  return v_id;
end;
$$;

-- Marca o desmarca un hábito en un día: hoy o hasta 2 días antes, dentro del reto activo.
create or replace function public.set_habit_done(p_habit_id uuid, p_day date, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_h public.habits;
  v_c public.challenges;
  v_me public.challenge_members;
  v_today date;
begin
  select * into v_h from public.habits where id = p_habit_id;
  if v_h.id is null then
    raise exception 'Hábito no encontrado' using errcode = 'P0002';
  end if;
  if v_h.member_id is not null then
    select * into v_me from public.challenge_members where id = v_h.member_id;
  else
    select * into v_me from public.challenge_members
     where challenge_id = v_h.challenge_id and user_id = v_uid;
  end if;
  if v_me.id is null or v_me.user_id <> v_uid or v_me.status <> 'active' then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if not v_h.is_active then
    raise exception 'Este hábito está pausado' using errcode = '22023';
  end if;
  perform public.refresh_challenge_statuses(v_me.challenge_id);
  select * into v_c from public.challenges where id = v_me.challenge_id;
  if v_c.status <> 'active' then
    raise exception 'Solo puedes registrar hábitos mientras el reto está activo' using errcode = '22023';
  end if;
  v_today := public.challenge_today(v_c.timezone);
  if p_day is null or p_day > v_today or p_day < v_today - 2
     or p_day < greatest(v_c.start_date, (v_me.joined_at at time zone v_c.timezone)::date)
     or p_day > v_c.end_date then
    raise exception 'Solo puedes registrar hoy o los 2 días anteriores' using errcode = '22023';
  end if;

  insert into public.habit_records (habit_id, member_id, local_day, completed)
  values (p_habit_id, v_me.id, p_day, coalesce(p_done, false))
  on conflict on constraint habit_records_unique
  do update set completed = excluded.completed
  where public.habit_records.completed is distinct from excluded.completed;
end;
$$;

-- Agua, pasos y minutos activos de un día (hoy o hasta 2 días antes). null = no lo registraste.
create or replace function public.log_daily_activity(
  p_day date,
  p_water_ml integer,
  p_steps integer,
  p_active_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
begin
  -- El día lo calcula el dispositivo en su zona horaria; se acepta con un margen de ±1 día.
  if p_day is null or p_day > (now() at time zone 'UTC')::date + 1 or p_day < (now() at time zone 'UTC')::date - 3 then
    raise exception 'Solo puedes registrar hoy o los 2 días anteriores' using errcode = '22023';
  end if;
  if p_water_ml is not null and p_water_ml not between 0 and 10000
     or p_steps is not null and p_steps not between 0 and 100000
     or p_active_minutes is not null and p_active_minutes not between 0 and 1440 then
    raise exception 'Valor fuera de rango' using errcode = '22023';
  end if;
  insert into public.daily_activity (user_id, local_day, water_ml, steps, active_minutes)
  values (v_uid, p_day, p_water_ml, p_steps, p_active_minutes)
  on conflict on constraint daily_activity_unique
  do update set water_ml = excluded.water_ml, steps = excluded.steps, active_minutes = excluded.active_minutes;
end;
$$;

-- Todo lo de "Mis hábitos" para un día: hábitos con su estado, estadísticas, últimos 14 días y actividad.
-- p_day null = hoy en la zona del reto.
create or replace function public.get_my_habits(p_challenge_id uuid, p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_c public.challenges;
  v_me public.challenge_members;
  v_today date;
  v_day date;
  v_from date;
  v_hs record;
  v_result jsonb;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  select * into v_me from public.challenge_members
   where challenge_id = p_challenge_id and user_id = v_uid and status = 'active';
  if v_c.id is null or v_me.id is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  v_today := public.challenge_today(v_c.timezone);
  v_day := coalesce(p_day, v_today);
  v_from := greatest(v_c.start_date, (v_me.joined_at at time zone v_c.timezone)::date);
  select * into v_hs from public.member_habit_stats(v_me.id);

  select jsonb_build_object(
    'challengeId', v_c.id,
    'challengeName', v_c.name,
    'status', v_c.status,
    'isAdmin', v_me.role = 'admin',
    'today', v_today,
    'day', v_day,
    -- Días que se pueden marcar: hoy y 2 antes, dentro del reto y desde tu ingreso.
    'minDay', greatest(v_today - 2, v_from),
    'maxDay', least(v_today, v_c.end_date),
    'pointsPerHabit', coalesce((v_c.points_config ->> 'habitCompleted')::integer, 0),
    'stats', jsonb_build_object('habitsDone', v_hs.habits_done, 'bestStreak', v_hs.best_streak,
                                'currentStreak', v_hs.current_streak),
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id, 'name', h.name, 'description', h.description, 'icon', h.icon,
        'personal', h.member_id is not null, 'isActive', h.is_active,
        'done', coalesce((select hr.completed from public.habit_records hr
                           where hr.habit_id = h.id and hr.member_id = v_me.id and hr.local_day = v_day), false))
        order by (h.member_id is not null), h.created_at, h.id)
        from public.habits h
       where (h.challenge_id = p_challenge_id or h.member_id = v_me.id)
         and (h.is_active or v_me.role = 'admin' and h.challenge_id is not null)
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d::date,
        'done', (select count(*) from public.habit_records hr join public.habits h on h.id = hr.habit_id
                  where hr.member_id = v_me.id and hr.local_day = d::date and hr.completed
                    and h.challenge_id = p_challenge_id)) order by d)
        from generate_series(greatest(v_from, v_today - 13), least(v_today, v_c.end_date), interval '1 day') d
    ), '[]'::jsonb),
    'challengeHabits', (select count(*) from public.habits h where h.challenge_id = p_challenge_id and h.is_active),
    'activity', (select jsonb_build_object('waterMl', a.water_ml, 'steps', a.steps, 'activeMinutes', a.active_minutes)
                   from public.daily_activity a where a.user_id = v_uid and a.local_day = v_day)
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke execute on function public.member_habit_stats(uuid) from public, anon, authenticated;
revoke execute on function public.on_habit_record_scoring() from public, anon, authenticated;
revoke execute on function public.reward_condition_met(text, jsonb, numeric, integer, integer, text, integer, integer) from public, anon;
revoke execute on function public.save_habit(uuid, uuid, text, text, text, boolean, boolean) from public, anon;
revoke execute on function public.set_habit_done(uuid, date, boolean) from public, anon;
revoke execute on function public.log_daily_activity(date, integer, integer, integer) from public, anon;
revoke execute on function public.get_my_habits(uuid, date) from public, anon;
grant execute on function public.save_habit(uuid, uuid, text, text, text, boolean, boolean) to authenticated;
grant execute on function public.set_habit_done(uuid, date, boolean) to authenticated;
grant execute on function public.log_daily_activity(date, integer, integer, integer) to authenticated;
grant execute on function public.get_my_habits(uuid, date) to authenticated;
