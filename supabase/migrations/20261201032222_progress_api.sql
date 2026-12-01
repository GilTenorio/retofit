-- RetoFit · Fase 3: objetivo personal y registros de peso.
-- El objetivo solo se escribe con set_my_goal (fechas y bloqueo los decide el servidor).
-- Los registros de peso se insertan y editan directo (RLS + trigger prepare_weight_record).

-- ---------------------------------------------------------------------------
-- Objetivo personal
-- ---------------------------------------------------------------------------

-- El cliente ya no escribe participant_goals directamente.
revoke insert, update on public.participant_goals from authenticated;

-- Crea o actualiza mi objetivo en un reto.
--  * Antes de iniciar: editable libremente; se bloquea cuando el reto arranca.
--  * Si me uno con el reto en curso: inicia hoy y queda bloqueado al guardarlo.
--  * Bloqueado: solo el admin lo desbloquea (unlock_goal) para una corrección.
create or replace function public.set_my_goal(
  p_challenge_id uuid,
  p_start_weight_kg numeric,
  p_target_weight_kg numeric,
  p_weekly_target_kg numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_member public.challenge_members;
  v_c public.challenges;
  v_goal public.participant_goals;
  v_today date;
  v_start date;
  v_lock timestamptz;
  v_id uuid;
begin
  perform public.refresh_challenge_statuses(p_challenge_id);
  select * into v_c from public.challenges where id = p_challenge_id;
  select * into v_member from public.challenge_members
   where challenge_id = p_challenge_id and user_id = v_uid and status = 'active';
  if v_c.id is null or v_member.id is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_c.status not in ('pending', 'active') then
    raise exception 'Este reto ya no acepta cambios' using errcode = '42501';
  end if;
  if p_start_weight_kg is null or p_target_weight_kg is null
     or p_start_weight_kg not between 20 and 400 or p_target_weight_kg not between 20 and 400 then
    raise exception 'Peso fuera de rango' using errcode = '22023';
  end if;
  if p_target_weight_kg >= p_start_weight_kg then
    raise exception 'El peso objetivo debe ser menor al inicial' using errcode = '22023';
  end if;

  select * into v_goal from public.participant_goals where member_id = v_member.id;
  if v_goal.id is not null and v_goal.locked_at is not null then
    raise exception 'El objetivo está bloqueado porque el reto ya inició' using errcode = '42501';
  end if;

  v_today := public.challenge_today(v_c.timezone);
  v_start := case when v_c.status = 'pending' then v_c.start_date else greatest(v_c.start_date, v_today) end;
  v_lock := case when v_c.status = 'active' then now() end;

  perform set_config('retofit.internal', 'on', true);
  insert into public.participant_goals (member_id, start_weight_kg, target_weight_kg, start_date, target_date, weekly_target_kg, locked_at)
  values (v_member.id, round(p_start_weight_kg, 2), round(p_target_weight_kg, 2), v_start, v_c.end_date,
          round(p_weekly_target_kg, 2), v_lock)
  on conflict (member_id) do update
    set start_weight_kg = excluded.start_weight_kg,
        target_weight_kg = excluded.target_weight_kg,
        start_date = excluded.start_date,
        target_date = excluded.target_date,
        weekly_target_kg = excluded.weekly_target_kg,
        locked_at = excluded.locked_at
  returning id into v_id;
  perform set_config('retofit.internal', 'off', true);
  return v_id;
end;
$$;

-- Admin: desbloquea el objetivo de un participante para una corrección (queda en auditoría).
create or replace function public.unlock_goal(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.challenge_members;
  v_c public.challenges;
begin
  perform public.require_auth();
  select * into v_m from public.challenge_members where id = p_member_id;
  if v_m.id is null or not public.is_challenge_admin(v_m.challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select * into v_c from public.challenges where id = v_m.challenge_id;
  perform set_config('retofit.internal', 'on', true);
  update public.participant_goals set locked_at = null where member_id = p_member_id;
  perform set_config('retofit.internal', 'off', true);
  insert into public.notifications (user_id, type, payload)
  values (v_m.user_id, 'goal_unlocked', jsonb_build_object('challengeId', v_c.id, 'challengeName', v_c.name));
end;
$$;

-- ---------------------------------------------------------------------------
-- Registros de peso: el cliente ve también si un registro aún se puede editar.
-- ---------------------------------------------------------------------------

-- Mi objetivo y mis registros en un reto (una sola llamada para la pantalla de progreso).
create or replace function public.get_my_progress(p_challenge_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_member public.challenge_members;
  v_result jsonb;
begin
  select * into v_member from public.challenge_members
   where challenge_id = p_challenge_id and user_id = v_uid and status = 'active';
  if v_member.id is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'memberId', v_member.id,
    'shareWeight', v_member.share_weight,
    'shareWeightWithAdmin', v_member.share_weight_with_admin,
    'goal', (
      select jsonb_build_object(
        'startWeightKg', g.start_weight_kg, 'targetWeightKg', g.target_weight_kg,
        'startDate', g.start_date, 'targetDate', g.target_date,
        'weeklyTargetKg', g.weekly_target_kg, 'lockedAt', g.locked_at)
      from public.participant_goals g where g.member_id = v_member.id
    ),
    'records', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'weightKg', w.weight_kg, 'recordedAt', w.recorded_at, 'localDay', w.local_day,
        'note', w.note, 'editable', w.created_at > now() - interval '48 hours',
        'edited', w.updated_at > w.created_at + interval '1 second')
        order by w.recorded_at)
      from public.weight_records w
      where w.member_id = v_member.id and w.deleted_at is null
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function
  public.set_my_goal(uuid, numeric, numeric, numeric),
  public.unlock_goal(uuid),
  public.get_my_progress(uuid)
from public, anon;

grant execute on function
  public.set_my_goal(uuid, numeric, numeric, numeric),
  public.unlock_goal(uuid),
  public.get_my_progress(uuid)
to authenticated;
