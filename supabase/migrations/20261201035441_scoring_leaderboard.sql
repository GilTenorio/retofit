-- RetoFit · Fase 4: puntos, insignias, clasificación con privacidad y cierre del reto.
-- Todo se calcula aquí; el cliente solo lee (get_leaderboard, points_transactions, user_achievements).

-- ---------------------------------------------------------------------------
-- Puntos e insignias de un participante
-- ---------------------------------------------------------------------------
-- Se recalcula de forma determinista a partir de sus registros vigentes, así que corregir o borrar un
-- registro (dentro de las 48 h) ajusta los puntos sin duplicarlos. Reglas:
--   * weight_log: un registro por día (reto diario) o por semana lunes-domingo (reto semanal).
--   * week_completed: reto diario = registraste todos los días de esa semana que caen dentro del reto
--     (desde tu ingreso), con un mínimo de 3; reto semanal = registraste el día de pesaje.
--   * milestone (50 %) y goal_reached (100 %): una sola vez, el primer día que lo alcanzas.
--   * manual: no se toca.
-- Las insignias no se retiran una vez obtenidas.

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
  if v_c.status = 'cancelled' then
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
  desired(reason, local_day, points) as (
    select 'weight_log', d.local_day, coalesce((v_c.points_config ->> 'weightLog')::integer, 0)
      from days d where v_c.log_frequency = 'daily'
    union all
    select 'weight_log', q.first_day, coalesce((v_c.points_config ->> 'weightLog')::integer, 0)
      from required q where v_c.log_frequency = 'weekly'
    union all
    select 'week_completed', q.last_day, coalesce((v_c.points_config ->> 'weekCompleted')::integer, 0)
      from required q
     where v_c.log_frequency = 'daily' and q.needed >= 3 and q.logged >= q.needed
    union all
    select 'week_completed', d.local_day, coalesce((v_c.points_config ->> 'weekCompleted')::integer, 0)
      from days d
     where v_c.log_frequency = 'weekly' and extract(isodow from d.local_day) = v_c.weigh_in_weekday
    union all
    select 'milestone', min(r2.local_day), coalesce((v_c.points_config ->> 'milestoneHalfway')::integer, 0)
      from recs r2 where r2.pct >= 50 having count(*) > 0
    union all
    select 'goal_reached', min(r3.local_day), coalesce((v_c.points_config ->> 'goalReached')::integer, 0)
      from recs r3 where r3.pct >= 100 having count(*) > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'local_day', local_day, 'points', points)), '[]'::jsonb)
    into v_desired
    from desired where points > 0;

  -- Quita lo que ya no corresponde (registro borrado o corregido) y agrega lo nuevo.
  delete from public.points_transactions t
   where t.member_id = p_member_id
     and t.reason in ('weight_log', 'week_completed', 'milestone', 'goal_reached')
     and not exists (
       select 1 from jsonb_to_recordset(v_desired) as d(reason text, local_day date, points integer)
        where d.reason = t.reason
          and (d.local_day = t.local_day or d.reason in ('milestone', 'goal_reached'))
     );

  insert into public.points_transactions (member_id, reason, points, local_day)
  select p_member_id, d.reason, d.points, d.local_day
    from jsonb_to_recordset(v_desired) as d(reason text, local_day date, points integer)
   where not exists (
     select 1 from public.points_transactions t
      where t.member_id = p_member_id and t.reason = d.reason
        and (t.local_day = d.local_day or d.reason in ('milestone', 'goal_reached'))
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

create or replace function public.on_weight_record_scoring()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.recalculate_member_scoring(new.member_id);
  return null;
end;
$$;

create trigger weight_records_scoring
  after insert or update on public.weight_records
  for each row execute function public.on_weight_record_scoring();

-- ---------------------------------------------------------------------------
-- Clasificación
-- ---------------------------------------------------------------------------
-- Orden: criterio principal, luego el otro criterio, luego constancia, luego quien llegó antes a su
-- marca (primer registro con su avance actual, o su último punto) y al final quien se unió antes.
-- Constancia = días (o semanas, en retos semanales) con registro / días transcurridos desde tu ingreso.

create or replace function public.compute_challenge_ranking(p_challenge_id uuid)
returns table (
  member_id uuid,
  progress_percent numeric,
  total_points integer,
  consistency_percent numeric,
  reached_at timestamptz,
  rank integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select ch.id, ch.timezone, ch.log_frequency, ch.ranking_criterion,
           least(ch.end_date, public.challenge_today(ch.timezone)) as upto, ch.start_date
    from public.challenges ch where ch.id = p_challenge_id
  ),
  mem as (
    select m.id, m.joined_at, m.total_points,
           greatest(c.start_date, (m.joined_at at time zone c.timezone)::date) as from_day
    from public.challenge_members m, c
    where m.challenge_id = c.id and m.status = 'active'
  ),
  recs as (
    select w.member_id, w.local_day, w.weight_kg, w.recorded_at
    from public.weight_records w join mem on mem.id = w.member_id
    where w.deleted_at is null
  ),
  latest as (
    select distinct on (r.member_id) r.member_id, r.weight_kg
    from recs r order by r.member_id, r.recorded_at desc
  ),
  prog as (
    select mem.id,
           coalesce(case when g.id is null or l.weight_kg is null then 0
                         else least(100, greatest(0, (g.start_weight_kg - l.weight_kg)
                                                     / nullif(g.start_weight_kg - g.target_weight_kg, 0) * 100))
                    end, 0) as pct,
           g.start_weight_kg, g.target_weight_kg
    from mem
    left join public.participant_goals g on g.member_id = mem.id
    left join latest l on l.member_id = mem.id
  ),
  cons as (
    select mem.id,
           case
             when c.upto < mem.from_day then 0
             when c.log_frequency = 'weekly' then
               least(100, 100.0 * (select count(distinct date_trunc('week', r.local_day::timestamp)) from recs r
                                    where r.member_id = mem.id and r.local_day between mem.from_day and c.upto)
                     / ((date_trunc('week', c.upto::timestamp)::date - date_trunc('week', mem.from_day::timestamp)::date) / 7 + 1))
             else
               least(100, 100.0 * (select count(distinct r.local_day) from recs r
                                    where r.member_id = mem.id and r.local_day between mem.from_day and c.upto)
                     / (c.upto - mem.from_day + 1))
           end as pct
    from mem, c
  ),
  reached as (
    select mem.id,
           case when c.ranking_criterion = 'points' then
                  (select max(t.created_at) from public.points_transactions t where t.member_id = mem.id)
                when p.pct > 0 then
                  (select min(r.recorded_at) from recs r
                    where r.member_id = mem.id
                      and least(100, (p.start_weight_kg - r.weight_kg)
                                     / nullif(p.start_weight_kg - p.target_weight_kg, 0) * 100) >= p.pct - 0.0001)
           end as at
    from mem
    cross join c
    join prog p on p.id = mem.id
  )
  select mem.id, round(p.pct, 2), mem.total_points, round(cs.pct, 2), rc.at,
         (row_number() over (
            order by
              case when c.ranking_criterion = 'points' then mem.total_points::numeric else p.pct end desc,
              case when c.ranking_criterion = 'points' then p.pct else mem.total_points::numeric end desc,
              cs.pct desc,
              rc.at asc nulls last,
              mem.joined_at asc))::integer
  from mem
  cross join c
  join prog p on p.id = mem.id
  join cons cs on cs.id = mem.id
  join reached rc on rc.id = mem.id;
$$;

-- Clasificación para la app. Nunca devuelve kilos de quien no los compartió.
create or replace function public.get_leaderboard(p_challenge_id uuid)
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
  v_result jsonb;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  v_admin := public.is_challenge_admin(p_challenge_id);
  if v_c.id is null or not (public.is_challenge_member(p_challenge_id) or v_admin) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  with ranked as (
    select r.*, m.user_id, m.share_weight, m.share_weight_with_admin,
           case when v_c.status = 'finished' then coalesce(m.final_rank, r.rank) else r.rank end as shown_rank
    from public.compute_challenge_ranking(p_challenge_id) r
    join public.challenge_members m on m.id = r.member_id
  )
  select jsonb_build_object(
    'challengeId', v_c.id,
    'criterion', v_c.ranking_criterion,
    'status', v_c.status,
    'frozen', v_c.status = 'finished',
    'entries', coalesce(jsonb_agg(jsonb_build_object(
      'memberId', x.member_id,
      'displayName', p.display_name,
      'avatarUrl', p.avatar_url,
      'isMe', x.user_id = v_uid,
      'rank', x.shown_rank,
      'goalProgressPercent', x.progress_percent,
      'totalPoints', x.total_points,
      'consistencyPercent', x.consistency_percent,
      'hasGoal', g.id is not null,
      'weightChangeKg', case
        when g.id is not null and (
               x.user_id = v_uid
               or (x.share_weight and v_c.allow_weight_sharing)
               or (v_admin and x.share_weight_with_admin))
        then (select round(w.weight_kg - g.start_weight_kg, 2) from public.weight_records w
               where w.member_id = x.member_id and w.deleted_at is null order by w.recorded_at desc limit 1)
      end
    ) order by x.shown_rank), '[]'::jsonb)
  ) into v_result
  from ranked x
  join public.profiles p on p.id = x.user_id
  left join public.participant_goals g on g.member_id = x.member_id;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cierre del reto: clasificación congelada, insignias finales y aviso a cada participante
-- ---------------------------------------------------------------------------

create or replace function public.finalize_challenge_ranking(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.challenges;
  v_count integer;
  r record;
begin
  select * into v_c from public.challenges where id = p_challenge_id;
  if v_c.id is null or v_c.status <> 'finished' then
    return;
  end if;
  select count(*) into v_count from public.challenge_members where challenge_id = p_challenge_id and status = 'active';

  perform set_config('retofit.internal', 'on', true);
  for r in select * from public.compute_challenge_ranking(p_challenge_id) loop
    update public.challenge_members set final_rank = r.rank where id = r.member_id and final_rank is null;

    insert into public.user_achievements (user_id, achievement_id, challenge_id)
    select m.user_id, a.id, p_challenge_id
      from public.challenge_members m, public.achievements a
     where m.id = r.member_id
       and ((a.code = 'challenge_champion' and r.rank = 1 and (r.progress_percent > 0 or r.total_points > 0))
            or (a.code = 'team_player' and r.consistency_percent >= 80))
    on conflict on constraint user_achievements_unique do nothing;

    insert into public.notifications (user_id, type, payload)
    select m.user_id, 'challenge_finished',
           jsonb_build_object('challengeId', v_c.id, 'challengeName', v_c.name, 'rank', r.rank, 'participants', v_count)
      from public.challenge_members m where m.id = r.member_id;
  end loop;
end;
$$;

-- Igual que en la fase 2, pero al terminar un reto congela su clasificación.
create or replace function public.refresh_challenge_statuses(p_challenge_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changed integer := 0;
  v_count integer;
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

  update public.challenges c
     set status = 'active'
   where c.status = 'pending'
     and c.start_date <= public.challenge_today(c.timezone)
     and (p_challenge_id is null or c.id = p_challenge_id);
  get diagnostics v_count = row_count;
  v_changed := v_changed + v_count;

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

  perform set_config('retofit.internal', 'off', true);
  return v_changed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos: solo get_leaderboard es parte de la API; lo demás es interno.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.recalculate_member_scoring(uuid),
  public.on_weight_record_scoring(),
  public.compute_challenge_ranking(uuid),
  public.finalize_challenge_ranking(uuid)
from public, anon, authenticated;

revoke execute on function public.get_leaderboard(uuid) from public, anon;
grant execute on function public.get_leaderboard(uuid) to authenticated;

-- Puntos e insignias de lo que ya se registró antes de esta migración.
select public.recalculate_member_scoring(m.id)
  from public.challenge_members m
  join public.challenges c on c.id = m.challenge_id
 where m.status = 'active' and c.status in ('active', 'finished');
