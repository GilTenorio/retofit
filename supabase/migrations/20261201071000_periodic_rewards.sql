-- Premios por intervalo: cada semana (lunes a domingo) o cada mes (calendario), en la zona horaria del reto.
-- Se miden dentro del periodo: lugar por puntos, puntos o hábitos del reto cumplidos. Al terminar el periodo
-- (al día siguiente de terminar; lo revisa pg_cron cada 30 min y la app al abrirse) se dan a quienes cumplen,
-- hasta la cantidad por periodo.

alter table public.rewards
  add column if not exists recurrence text not null default 'none' check (recurrence in ('none', 'weekly', 'monthly'));

-- Un premio periódico se puede ganar una vez por periodo.
alter table public.reward_assignments add column if not exists period_start date;
alter table public.reward_assignments drop constraint if exists reward_assignments_unique;
alter table public.reward_assignments
  add constraint reward_assignments_unique unique nulls not distinct (reward_id, member_id, period_start);

-- Periodos ya revisados (para dar los premios una sola vez aunque nadie gane).
create table if not exists public.reward_period_evaluations (
  reward_id     uuid not null references public.rewards (id) on delete cascade,
  period_start  date not null,
  evaluated_at  timestamptz not null default now(),
  primary key (reward_id, period_start)
);
alter table public.reward_period_evaluations enable row level security;
alter table public.reward_period_evaluations force row level security;
revoke all on public.reward_period_evaluations from anon, authenticated;

-- Primer día del periodo que contiene p_day.
create or replace function public.period_start_of(p_recurrence text, p_day date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_recurrence
           when 'weekly' then date_trunc('week', p_day::timestamp)::date
           when 'monthly' then date_trunc('month', p_day::timestamp)::date
         end;
$$;

-- Último día del periodo que empieza en p_start.
create or replace function public.period_end_of(p_recurrence text, p_start date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_recurrence
           when 'weekly' then p_start + 6
           when 'monthly' then (p_start + interval '1 month' - interval '1 day')::date
         end;
$$;

-- Puntos y hábitos de un miembro en el periodo actual (semana o mes), para mostrar cuánto le falta.
create or replace function public.member_period_stats(p_member_id uuid, p_recurrence text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.challenges;
  v_today date;
  v_start date;
  v_end date;
  v_rank integer;
begin
  select c.* into v_c from public.challenges c join public.challenge_members m on m.challenge_id = c.id
   where m.id = p_member_id;
  if v_c.id is null then
    return null;
  end if;
  v_today := least(greatest(public.challenge_today(v_c.timezone), v_c.start_date), v_c.end_date);
  v_start := greatest(public.period_start_of(p_recurrence, v_today), v_c.start_date);
  v_end := least(public.period_end_of(p_recurrence, public.period_start_of(p_recurrence, v_today)), v_c.end_date);
  select x.rank into v_rank from public.period_ranking(v_c.id, v_start, v_end) x where x.member_id = p_member_id;
  return jsonb_build_object(
    'start', v_start, 'end', v_end,
    'points', (select coalesce(sum(t.points), 0) from public.points_transactions t
                where t.member_id = p_member_id and t.local_day between v_start and v_end),
    'habits', (select count(*) from public.habit_records hr join public.habits h on h.id = hr.habit_id
                where hr.member_id = p_member_id and hr.completed and h.challenge_id = v_c.id
                  and hr.local_day between v_start and v_end),
    'rank', v_rank);
end;
$$;
revoke execute on function public.member_period_stats(uuid, text) from public, anon, authenticated;

-- Clasificación del periodo por puntos ganados en él. Empate: quien sumó primero. Solo quien sumó algo.
create or replace function public.period_ranking(p_challenge_id uuid, p_start date, p_end date)
returns table (member_id uuid, points integer, habits integer, rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with pts as (
    select m.id as member_id,
           coalesce(sum(t.points), 0)::integer as points,
           min(t.created_at) as first_at,
           (select count(*)::integer from public.habit_records hr join public.habits h on h.id = hr.habit_id
             where hr.member_id = m.id and hr.completed and h.challenge_id = p_challenge_id
               and hr.local_day between p_start and p_end) as habits
      from public.challenge_members m
      left join public.points_transactions t on t.member_id = m.id and t.local_day between p_start and p_end
     where m.challenge_id = p_challenge_id and m.status = 'active'
     group by m.id
  )
  select p.member_id, p.points, p.habits,
         case when p.points > 0 then (row_number() over (order by p.points desc, p.first_at, p.member_id))::integer end
    from pts p;
$$;
revoke execute on function public.period_ranking(uuid, date, date) from public, anon, authenticated;

-- Da los premios periódicos de los periodos que ya terminaron (una sola vez por periodo).
create or replace function public.evaluate_periodic_rewards(p_challenge_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.challenges;
  v_today date;
  v_start date;
  v_end date;
  v_count integer;
  v_id uuid;
  v_new integer := 0;
  rw record;
  w record;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  if v_c.id is null or v_c.status not in ('active', 'finished') then
    return 0;
  end if;
  v_today := public.challenge_today(v_c.timezone);

  for rw in
    select r.id, r.quantity, r.recurrence, r.eligible_member_ids, rr.condition_type, rr.params
      from public.rewards r join public.reward_rules rr on rr.reward_id = r.id
     where r.challenge_id = p_challenge_id and r.recurrence <> 'none'
     order by r.created_at, r.id
  loop
    v_start := public.period_start_of(rw.recurrence, v_c.start_date);
    -- Un periodo se cierra un día después de su último día, para dar chance a quien registra tarde.
    while v_start <= v_c.end_date
          and least(public.period_end_of(rw.recurrence, v_start), v_c.end_date) < v_today - 1 loop
      if not exists (select 1 from public.reward_period_evaluations e where e.reward_id = rw.id and e.period_start = v_start) then
        insert into public.reward_period_evaluations (reward_id, period_start) values (rw.id, v_start)
        on conflict do nothing;
        if found then
          v_end := least(public.period_end_of(rw.recurrence, v_start), v_c.end_date);
          v_count := 0;
          for w in
            select x.member_id from public.period_ranking(p_challenge_id, greatest(v_start, v_c.start_date), v_end) x
             where (rw.eligible_member_ids is null or x.member_id = any (rw.eligible_member_ids))
               and case rw.condition_type
                     when 'rank_position' then x.rank = (rw.params ->> 'position')::integer
                     when 'points_total' then x.points >= (rw.params ->> 'points')::integer
                     when 'habits_count' then x.habits >= (rw.params ->> 'count')::integer
                     else false
                   end
             order by x.rank nulls last, x.member_id
          loop
            exit when v_count >= rw.quantity;
            v_id := null;
            insert into public.reward_assignments (reward_id, member_id, status, earned_at, period_start)
            values (rw.id, w.member_id, 'earned', now(), v_start)
            on conflict on constraint reward_assignments_unique do nothing
            returning id into v_id;
            if v_id is not null then
              perform public.notify_reward_earned(v_id);
              v_count := v_count + 1;
              v_new := v_new + 1;
            end if;
          end loop;
        end if;
      end if;
      v_start := public.period_end_of(rw.recurrence, v_start) + 1;
    end loop;
  end loop;
  return v_new;
end;
$$;
revoke execute on function public.evaluate_periodic_rewards(uuid) from public, anon, authenticated;

drop function if exists public.save_reward(uuid, uuid, text, text, text, text, numeric, text, integer, date, text, jsonb);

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
  v_group numeric;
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
  v_group := public.challenge_group_progress(v_c.id);

  for rw in
    select r.id, r.quantity, rr.condition_type, rr.params
      from public.rewards r
      join public.reward_rules rr on rr.reward_id = r.id
     where r.challenge_id = v_c.id
       and rr.condition_type <> 'manual'
       and r.recurrence = 'none'
       and (r.eligible_member_ids is null or p_member_id = any (r.eligible_member_ids))
       and not exists (select 1 from public.reward_assignments a where a.reward_id = r.id and a.member_id = p_member_id)
     order by r.created_at, r.id
  loop
    -- Meta grupal: el promedio de avance del grupo llega al porcentaje (y cada quien tiene su objetivo).
    continue when not (case when rw.condition_type = 'group_goal'
                            then v_group >= (rw.params ->> 'percent')::numeric
                                 and exists (select 1 from public.participant_goals g where g.member_id = p_member_id)
                            else public.reward_condition_met(rw.condition_type, rw.params, v_progress,
                                                             v_points, v_m.final_rank, v_c.status, v_habits, v_streak)
                       end);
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
  p_params jsonb default '{}'::jsonb,
  p_recurrence text default 'none'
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
    -- En un premio periódico la cantidad es por periodo: cuenta el periodo con más ganadores.
    select coalesce(max(n), 0) into v_assigned
      from (select count(*) as n from public.reward_assignments where reward_id = p_reward_id group by period_start) x;
  end if;

  if p_quantity is null or p_quantity not between 1 and 1000 then
    raise exception 'Cantidad inválida' using errcode = '22023';
  end if;
  if p_quantity < v_assigned then
    raise exception 'Ya hay % ganadores; la cantidad no puede ser menor', v_assigned using errcode = '22023';
  end if;

  -- Premios por periodo: cada semana o cada mes, con condiciones que se miden dentro del periodo.
  p_recurrence := coalesce(p_recurrence, 'none');
  if p_recurrence not in ('none', 'weekly', 'monthly') then
    raise exception 'Frecuencia del premio inválida' using errcode = '22023';
  end if;
  if p_recurrence <> 'none' and p_condition_type not in ('rank_position', 'points_total', 'habits_count') then
    raise exception 'Un premio periódico solo puede ser por lugar, puntos o hábitos del periodo' using errcode = '22023';
  end if;
  if p_reward_id is not null and v_assigned > 0 and v_r.recurrence <> p_recurrence then
    raise exception 'La frecuencia no se puede cambiar cuando el premio ya tiene ganadores' using errcode = '22023';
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
      when 'group_goal' then
        v_n := (p_params ->> 'percent')::numeric;
        if v_n is null or v_n <> trunc(v_n) or v_n not between 1 and 100 then
          raise exception 'Porcentaje inválido' using errcode = '22023';
        end if;
        v_params := jsonb_build_object('percent', v_n::integer);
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
                                quantity, delivery_date, created_by, recurrence)
    values (p_challenge_id, btrim(p_name), coalesce(btrim(p_description), ''),
            coalesce(nullif(btrim(p_icon), ''), 'gift-outline'),
            p_type, round(p_monetary_value, 2), coalesce(nullif(upper(btrim(p_currency)), ''), 'MXN'),
            p_quantity, p_delivery_date, v_uid, p_recurrence)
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
           recurrence = p_recurrence,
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
  perform public.evaluate_periodic_rewards(p_challenge_id);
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
    'groupProgress', public.challenge_group_progress(p_challenge_id),
    'me', case when v_me.id is not null then jsonb_build_object(
      'memberId', v_me.id,
      'progressPercent', coalesce(v_progress, 0),
      'totalPoints', coalesce(v_points, 0),
      'rank', v_rank,
      'finalRank', v_me.final_rank,
      'hasGoal', exists (select 1 from public.participant_goals g where g.member_id = v_me.id),
      'habitsDone', coalesce(v_hs.habits_done, 0),
      'bestStreak', coalesce(v_hs.best_streak, 0),
      'currentStreak', coalesce(v_hs.current_streak, 0),
      'week', public.member_period_stats(v_me.id, 'weekly'),
      'month', public.member_period_stats(v_me.id, 'monthly')) end,
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'description', r.description, 'icon', r.icon, 'type', r.type,
        'monetaryValue', r.monetary_value, 'currency', r.currency, 'quantity', r.quantity,
        'deliveryDate', r.delivery_date,
        'recurrence', r.recurrence,
        'conditionType', coalesce(rr.condition_type, 'manual'),
        'params', coalesce(rr.params, '{}'::jsonb),
        'winners', coalesce((
          select jsonb_agg(jsonb_build_object(
            'assignmentId', a.id, 'memberId', a.member_id, 'displayName', p.display_name,
            'avatarUrl', p.avatar_url, 'isMe', m.user_id = v_uid, 'status', a.status,
            'earnedAt', a.earned_at, 'deliveredAt', a.delivered_at,
            'manual', a.assigned_by is not null, 'note', a.note, 'periodStart', a.period_start)
            order by a.period_start desc nulls first, a.earned_at, a.created_at)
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

create or replace function public.refresh_challenge_statuses(p_challenge_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changed integer := 0;
  r record;
begin
  perform set_config('retofit.internal', 'on', true);

  -- Al iniciar el reto, los objetivos quedan bloqueados.
  update public.participant_goals g
     set locked_at = now()
    from public.challenge_members m
    join public.challenges c on c.id = m.challenge_id
   where g.member_id = m.id
     and g.locked_at is null
     and c.status = 'pending'
     and c.start_date <= public.challenge_today(c.timezone)
     and (p_challenge_id is null or c.id = p_challenge_id);

  for r in
    update public.challenges c
       set status = 'active'
     where c.status = 'pending'
       and c.start_date <= public.challenge_today(c.timezone)
       and (p_challenge_id is null or c.id = p_challenge_id)
    returning c.id, c.name
  loop
    insert into public.notifications (user_id, type, payload)
    select m.user_id, 'challenge_started', jsonb_build_object('challengeId', r.id, 'challengeName', r.name)
      from public.challenge_members m
     where m.challenge_id = r.id and m.status = 'active';
    v_changed := v_changed + 1;
  end loop;

  for r in
    update public.challenges c
       set status = 'finished', finished_at = now()
     where c.status = 'active'
       and c.end_date < public.challenge_today(c.timezone)
       and (p_challenge_id is null or c.id = p_challenge_id)
    returning c.id
  loop
    perform public.finalize_challenge_ranking(r.id);
    v_changed := v_changed + 1;
  end loop;

  -- Premios por semana o por mes: se revisan los periodos que ya terminaron.
  for r in
    select c.id from public.challenges c
     where c.status in ('active', 'finished')
       and (p_challenge_id is null or c.id = p_challenge_id)
       and (c.status = 'active' or c.finished_at > now() - interval '35 days')
       and exists (select 1 from public.rewards w where w.challenge_id = c.id and w.recurrence <> 'none')
  loop
    perform public.evaluate_periodic_rewards(r.id);
  end loop;

  perform set_config('retofit.internal', 'off', true);
  return v_changed;
end;
$$;

create or replace function public.assign_reward_manually(p_reward_id uuid, p_member_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_r public.rewards;
  v_m public.challenge_members;
  v_count integer;
  v_id uuid;
begin
  select * into v_r from public.rewards where id = p_reward_id for update;
  if v_r.id is null or not public.is_challenge_admin(v_r.challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_r.recurrence <> 'none' then
    raise exception 'Los premios por semana o por mes se entregan solos al cerrar cada periodo' using errcode = '22023';
  end if;
  select * into v_m from public.challenge_members
   where id = p_member_id and challenge_id = v_r.challenge_id and status = 'active';
  if v_m.id is null then
    raise exception 'El participante no está en este reto' using errcode = '22023';
  end if;
  if exists (select 1 from public.reward_assignments where reward_id = p_reward_id and member_id = p_member_id) then
    raise exception 'Este participante ya tiene esta recompensa' using errcode = '23505';
  end if;
  select count(*) into v_count from public.reward_assignments where reward_id = p_reward_id;
  if v_count >= v_r.quantity then
    raise exception 'Ya no quedan recompensas disponibles' using errcode = '22023';
  end if;

  insert into public.reward_assignments (reward_id, member_id, status, earned_at, assigned_by, note)
  values (p_reward_id, p_member_id, 'earned', now(), v_uid, nullif(btrim(p_note), ''))
  returning id into v_id;
  perform public.notify_reward_earned(v_id);
  return v_id;
end;
$$;

revoke execute on function public.save_reward(uuid, uuid, text, text, text, text, numeric, text, integer, date, text, jsonb, text) from public, anon;
grant execute on function public.save_reward(uuid, uuid, text, text, text, text, numeric, text, integer, date, text, jsonb, text) to authenticated;
