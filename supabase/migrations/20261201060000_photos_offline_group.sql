-- RetoFit · Fase 8: fotos de progreso privadas, registro de peso sin conexión, meta grupal e invitaciones por correo.
--  * progress_photos: solo el dueño ve sus fotos (ni el admin). Archivo en progress-photos/<user_id>/<id>.<ext>.
--  * weight_records.client_id: identificador que pone el teléfono para reenviar sin duplicar lo que se guardó sin conexión.
--  * Meta grupal (premio group_goal): el promedio de avance de quienes tienen objetivo llega a un porcentaje.
--  * Invitaciones por correo: código de un solo uso, válido 14 días, que entra sin aprobación.

-- ---------------------------------------------------------------------------
-- Fotos de progreso
-- ---------------------------------------------------------------------------

create table public.progress_photos (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references public.challenge_members (id) on delete cascade,
  storage_path  text not null unique
                check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  taken_at      timestamptz not null default now(),
  local_day     date not null,
  note          text check (note is null or char_length(note) <= 280),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index progress_photos_member_idx on public.progress_photos (member_id, taken_at desc);

create trigger progress_photos_set_updated_at before update on public.progress_photos
  for each row execute function public.set_updated_at();

create or replace function public.prepare_progress_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_user uuid;
begin
  select c.timezone, m.user_id into v_tz, v_user
    from public.challenge_members m join public.challenges c on c.id = m.challenge_id
   where m.id = new.member_id;
  if split_part(new.storage_path, '/', 1) <> v_user::text then
    raise exception 'La foto no es tuya' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.progress_photos p where p.member_id = new.member_id) >= 200 then
    raise exception 'Llegaste al máximo de 200 fotos en este reto' using errcode = '22023';
  end if;
  if new.taken_at > now() + interval '5 minutes' then
    new.taken_at := now();
  end if;
  new.local_day := (new.taken_at at time zone v_tz)::date;
  return new;
end;
$$;

create trigger progress_photos_prepare
  before insert or update on public.progress_photos
  for each row execute function public.prepare_progress_photo();

alter table public.progress_photos enable row level security;
alter table public.progress_photos force row level security;
revoke all on public.progress_photos from anon, authenticated;
grant select, delete on public.progress_photos to authenticated;
grant insert (member_id, storage_path, taken_at, note) on public.progress_photos to authenticated;
grant update (note) on public.progress_photos to authenticated;

-- Privadas: solo el dueño, aunque comparta su peso.
create policy progress_photos_select_own on public.progress_photos
  for select to authenticated using ((select public.is_own_member(member_id)));
create policy progress_photos_insert_own on public.progress_photos
  for insert to authenticated with check ((select public.is_own_member(member_id)));
create policy progress_photos_update_own on public.progress_photos
  for update to authenticated using ((select public.is_own_member(member_id)));
create policy progress_photos_delete_own on public.progress_photos
  for delete to authenticated using ((select public.is_own_member(member_id)));

-- ---------------------------------------------------------------------------
-- Registro de peso sin conexión: identificador del dispositivo para no duplicar al reenviar
-- ---------------------------------------------------------------------------

alter table public.weight_records add column client_id uuid;
alter table public.weight_records add constraint weight_records_client_id_key unique (client_id);
grant insert (client_id) on public.weight_records to authenticated;

-- ---------------------------------------------------------------------------
-- Meta grupal
-- ---------------------------------------------------------------------------

-- Promedio de avance (0–100) de los participantes activos con objetivo. 0 si nadie tiene objetivo.
create or replace function public.challenge_group_progress(p_challenge_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(round(avg(x.progress_percent), 1), 0)
    from public.compute_challenge_ranking(p_challenge_id) x
   where exists (select 1 from public.participant_goals g where g.member_id = x.member_id);
$$;

-- Premios: la condición group_goal ahora se evalúa y se puede guardar.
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

-- Al registrar peso: puntos, premios propios y, si hay meta grupal, los de todo el grupo.
create or replace function public.on_weight_record_scoring()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenge uuid := public.member_challenge_id(new.member_id);
begin
  perform public.recalculate_member_scoring(new.member_id);
  perform public.evaluate_member_rewards(new.member_id);
  if exists (select 1 from public.rewards r join public.reward_rules rr on rr.reward_id = r.id
              where r.challenge_id = v_challenge and rr.condition_type = 'group_goal') then
    perform public.evaluate_challenge_rewards(v_challenge);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitaciones por correo
-- ---------------------------------------------------------------------------

-- El admin crea (o renueva) una invitación para un correo y obtiene su código; la app arma el mensaje.
create or replace function public.create_email_invitation(p_challenge_id uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_c public.challenges;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_inv public.challenge_invitations;
  v_count integer;
begin
  perform public.refresh_challenge_statuses(p_challenge_id);
  select * into v_c from public.challenges where id = p_challenge_id;
  if v_c.id is null or not public.is_challenge_admin(p_challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_c.status not in ('pending', 'active') then
    raise exception 'Este reto ya no acepta participantes' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'El correo no es válido' using errcode = '22023';
  end if;

  select * into v_inv from public.challenge_invitations
   where challenge_id = p_challenge_id and kind = 'email' and email = v_email and is_active
   order by created_at desc limit 1;
  if v_inv.id is not null then
    update public.challenge_invitations set expires_at = now() + interval '14 days' where id = v_inv.id;
    return v_inv.code;
  end if;

  select count(*) into v_count from public.challenge_invitations
   where challenge_id = p_challenge_id and kind = 'email' and is_active;
  if v_count >= 100 then
    raise exception 'Máximo 100 invitaciones por correo activas' using errcode = '22023';
  end if;

  insert into public.challenge_invitations (challenge_id, kind, code, email, created_by, expires_at)
  values (p_challenge_id, 'email', public.generate_invite_code(), v_email, v_uid, now() + interval '14 days')
  returning * into v_inv;
  return v_inv.code;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.challenge_invitations;
begin
  perform public.require_auth();
  select * into v_inv from public.challenge_invitations where id = p_invitation_id;
  if v_inv.id is null or v_inv.kind <> 'email' or not public.is_challenge_admin(v_inv.challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  update public.challenge_invitations set is_active = false where id = p_invitation_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Exportar: agrega la lista de fotos (sin las imágenes: esas se descargan desde la app).
-- ---------------------------------------------------------------------------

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
    'version', 3,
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
        'progressPhotos', coalesce((select jsonb_agg(jsonb_build_object('path', ph.storage_path, 'day', ph.local_day, 'note', ph.note)
                                                    order by ph.taken_at)
                                      from public.progress_photos ph where ph.member_id = m.id), '[]'::jsonb),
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

-- Invitaciones por código o por correo.
create or replace function public.preview_challenge_by_code(p_code text)
returns table (
  challenge_id uuid,
  name text,
  description text,
  cover_url text,
  start_date date,
  end_date date,
  status text,
  member_count integer,
  max_participants integer,
  requires_approval boolean,
  owner_name text,
  already_member boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
begin
  return query
  select c.id, c.name, c.description, c.cover_url, c.start_date, c.end_date, c.status,
         (select count(*)::integer from public.challenge_members m
           where m.challenge_id = c.id and m.status in ('active', 'pending')),
         c.max_participants, c.requires_approval,
         (select p.display_name from public.profiles p where p.id = c.owner_id),
         exists (select 1 from public.challenge_members m
                 where m.challenge_id = c.id and m.user_id = v_uid and m.status in ('active', 'pending'))
  from public.challenge_invitations i
  join public.challenges c on c.id = i.challenge_id
  where i.code = public.normalize_invite_code(p_code)
    and i.kind in ('code', 'email')
    and i.is_active
    and (i.expires_at is null or i.expires_at > now());
end;
$$;

create or replace function public.join_challenge(p_code text)
returns table (challenge_id uuid, result text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_c public.challenges;
  v_existing public.challenge_members;
  v_count integer;
  v_status text;
  v_inv public.challenge_invitations;
begin
  select * into v_inv
  from public.challenge_invitations i
  where i.code = public.normalize_invite_code(p_code)
    and i.kind in ('code', 'email')
    and i.is_active
    and (i.expires_at is null or i.expires_at > now());

  select c.* into v_c
  from public.challenge_invitations i
  join public.challenges c on c.id = i.challenge_id
  where i.id = v_inv.id
  for update of c;

  if v_c.id is null then
    raise exception 'El código no es válido o ya no está activo' using errcode = 'P0002';
  end if;

  perform public.refresh_challenge_statuses(v_c.id);
  select * into v_c from public.challenges c where c.id = v_c.id;

  if v_c.status not in ('pending', 'active') then
    raise exception 'Este reto ya no acepta participantes' using errcode = '42501';
  end if;
  if v_c.status = 'active'
     and public.challenge_today(v_c.timezone) > v_c.start_date + ((v_c.end_date - v_c.start_date) / 2) then
    raise exception 'El reto ya pasó de la mitad y no acepta nuevos participantes' using errcode = '42501';
  end if;

  select * into v_existing from public.challenge_members m where m.challenge_id = v_c.id and m.user_id = v_uid;
  if v_existing.id is not null then
    if v_existing.status in ('active', 'pending') then
      return query select v_c.id, 'already_member'::text;
      return;
    elsif v_existing.status = 'removed' then
      raise exception 'El administrador te retiró de este reto' using errcode = '42501';
    end if;
  end if;

  select count(*) into v_count
  from public.challenge_members m
  where m.challenge_id = v_c.id and m.status in ('active', 'pending');
  if v_count >= v_c.max_participants then
    raise exception 'El reto ya está lleno' using errcode = '54000';
  end if;

  -- Una invitación por correo la mandó el admin: entra sin aprobación.
  v_status := case when v_c.requires_approval and v_inv.kind <> 'email' then 'pending' else 'active' end;

  if v_existing.id is not null then
    update public.challenge_members
       set status = v_status, joined_at = now()
     where id = v_existing.id;
  else
    insert into public.challenge_members (challenge_id, user_id, role, status)
    values (v_c.id, v_uid, 'participant', v_status);
  end if;

  -- La invitación por correo es de un solo uso.
  if v_inv.kind = 'email' then
    update public.challenge_invitations
       set is_active = false, accepted_by = v_uid, accepted_at = now()
     where id = v_inv.id;
  end if;

  -- Aviso a los administradores.
  insert into public.notifications (user_id, type, payload)
  select m.user_id,
         case when v_status = 'pending' then 'member_requested' else 'member_joined' end,
         jsonb_build_object('challengeId', v_c.id, 'challengeName', v_c.name,
                            'memberName', (select p.display_name from public.profiles p where p.id = v_uid))
  from public.challenge_members m
  where m.challenge_id = v_c.id and m.role = 'admin' and m.status = 'active' and m.user_id <> v_uid;

  return query select v_c.id, case when v_status = 'pending' then 'pending' else 'joined' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke execute on function public.prepare_progress_photo() from public, anon, authenticated;
revoke execute on function public.challenge_group_progress(uuid) from public, anon, authenticated;
revoke execute on function public.create_email_invitation(uuid, text) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
grant execute on function public.create_email_invitation(uuid, text) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
