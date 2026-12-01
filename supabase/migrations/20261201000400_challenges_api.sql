-- RetoFit · Migración 0004: API de retos, invitaciones y participantes (fase 2).
-- Todas las funciones son security definer, validan permisos con auth.uid() y fijan search_path vacío.

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

-- Día de hoy en la zona horaria de un reto.
create or replace function public.challenge_today(p_timezone text)
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone p_timezone)::date;
$$;

-- Normaliza un código escrito por el usuario: mayúsculas, sin espacios ni guiones.
create or replace function public.normalize_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
$$;

create or replace function public.require_auth()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Estados automáticos: pendiente → activo → finalizado
-- ---------------------------------------------------------------------------

create or replace function public.refresh_challenge_statuses(p_challenge_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changed integer := 0;
  v_count integer;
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

  update public.challenges c
     set status = 'finished', finished_at = now()
   where c.status = 'active'
     and c.end_date < public.challenge_today(c.timezone)
     and (p_challenge_id is null or c.id = p_challenge_id);
  get diagnostics v_count = row_count;
  v_changed := v_changed + v_count;

  perform set_config('retofit.internal', 'off', true);
  return v_changed;
end;
$$;

-- Lo llama la app al abrir la lista de retos; solo toca los retos del usuario actual.
create or replace function public.sync_my_challenge_statuses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer := 0;
  r record;
begin
  for r in
    select distinct m.challenge_id
    from public.challenge_members m
    join public.challenges c on c.id = m.challenge_id
    where m.user_id = public.require_auth()
      and c.status in ('pending', 'active')
  loop
    v_total := v_total + public.refresh_challenge_statuses(r.challenge_id);
  end loop;
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- Crear reto
-- ---------------------------------------------------------------------------

create or replace function public.create_challenge(
  p_name text,
  p_start_date date,
  p_end_date date,
  p_timezone text,
  p_description text default '',
  p_max_participants integer default 50,
  p_requires_approval boolean default false,
  p_log_frequency text default 'daily',
  p_weigh_in_weekday smallint default null,
  p_ranking_criterion text default 'progress',
  p_modes text[] default array['individual_goal', 'points'],
  p_rules text default '',
  p_points_config jsonb default null,
  p_allow_weight_sharing boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_id uuid;
  v_today date;
  v_open integer;
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names tz where tz.name = p_timezone) then
    raise exception 'Zona horaria inválida' using errcode = '22023';
  end if;
  v_today := public.challenge_today(p_timezone);
  if p_start_date < v_today then
    raise exception 'La fecha de inicio no puede ser anterior a hoy' using errcode = '22023';
  end if;
  if p_end_date - p_start_date < 7 then
    raise exception 'El reto debe durar al menos 7 días' using errcode = '22023';
  end if;
  if p_end_date - p_start_date > 366 then
    raise exception 'El reto no puede durar más de un año' using errcode = '22023';
  end if;

  -- Límite anti-abuso: hasta 20 retos abiertos administrados por persona.
  select count(*) into v_open
  from public.challenges c
  where c.owner_id = v_uid and c.status in ('pending', 'active');
  if v_open >= 20 then
    raise exception 'Alcanzaste el máximo de 20 retos abiertos' using errcode = '54000';
  end if;

  insert into public.challenges (
    owner_id, name, description, start_date, end_date, timezone, max_participants, requires_approval,
    log_frequency, weigh_in_weekday, ranking_criterion, modes, rules, points_config, allow_weight_sharing, status
  ) values (
    v_uid, btrim(p_name), coalesce(p_description, ''), p_start_date, p_end_date, p_timezone, p_max_participants,
    p_requires_approval, p_log_frequency, case when p_log_frequency = 'weekly' then p_weigh_in_weekday end,
    p_ranking_criterion, p_modes, coalesce(p_rules, ''),
    coalesce(p_points_config, '{"weightLog":10,"habitCompleted":5,"weekCompleted":50,"milestoneHalfway":100,"goalReached":200}'::jsonb),
    p_allow_weight_sharing,
    case when p_start_date <= v_today then 'active' else 'pending' end
  )
  returning id into v_id;

  insert into public.challenge_members (challenge_id, user_id, role, status)
  values (v_id, v_uid, 'admin', 'active');

  insert into public.challenge_invitations (challenge_id, kind, code, created_by)
  values (v_id, 'code', public.generate_invite_code(), v_uid);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitaciones
-- ---------------------------------------------------------------------------

-- Vista previa pública (para quien tiene el código) antes de unirse.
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
    and i.kind = 'code'
    and i.is_active
    and (i.expires_at is null or i.expires_at > now());
end;
$$;

-- Resultado: 'joined' | 'pending' | 'already_member'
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
begin
  select c.* into v_c
  from public.challenge_invitations i
  join public.challenges c on c.id = i.challenge_id
  where i.code = public.normalize_invite_code(p_code)
    and i.kind = 'code'
    and i.is_active
    and (i.expires_at is null or i.expires_at > now())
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

  v_status := case when v_c.requires_approval then 'pending' else 'active' end;

  if v_existing.id is not null then
    update public.challenge_members
       set status = v_status, joined_at = now()
     where id = v_existing.id;
  else
    insert into public.challenge_members (challenge_id, user_id, role, status)
    values (v_c.id, v_uid, 'participant', v_status);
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

create or replace function public.regenerate_invite_code(p_challenge_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_code text;
begin
  if not public.is_challenge_admin(p_challenge_id) then
    raise exception 'Solo el administrador puede cambiar el código' using errcode = '42501';
  end if;
  update public.challenge_invitations
     set is_active = false
   where challenge_id = p_challenge_id and kind = 'code' and is_active;
  v_code := public.generate_invite_code();
  insert into public.challenge_invitations (challenge_id, kind, code, created_by)
  values (p_challenge_id, 'code', v_code, v_uid);
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Administración de participantes
-- ---------------------------------------------------------------------------

create or replace function public.approve_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.challenge_members;
  v_c public.challenges;
  v_count integer;
begin
  perform public.require_auth();
  select * into v_m from public.challenge_members where id = p_member_id;
  if v_m.id is null or not public.is_challenge_admin(v_m.challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_m.status <> 'pending' then
    return;
  end if;
  select * into v_c from public.challenges where id = v_m.challenge_id;
  select count(*) into v_count from public.challenge_members
   where challenge_id = v_m.challenge_id and status = 'active';
  if v_count >= v_c.max_participants then
    raise exception 'El reto ya está lleno' using errcode = '54000';
  end if;
  update public.challenge_members set status = 'active', joined_at = now() where id = p_member_id;
  insert into public.notifications (user_id, type, payload)
  values (v_m.user_id, 'membership_approved', jsonb_build_object('challengeId', v_c.id, 'challengeName', v_c.name));
end;
$$;

-- Rechazar una solicitud pendiente o retirar a un participante activo.
create or replace function public.remove_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.challenge_members;
  v_owner uuid;
begin
  perform public.require_auth();
  select * into v_m from public.challenge_members where id = p_member_id;
  if v_m.id is null or not public.is_challenge_admin(v_m.challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select owner_id into v_owner from public.challenges where id = v_m.challenge_id;
  if v_m.user_id = v_owner then
    raise exception 'No se puede retirar al creador del reto' using errcode = '42501';
  end if;
  if v_m.status = 'pending' then
    delete from public.challenge_members where id = p_member_id;
  else
    update public.challenge_members set status = 'removed' where id = p_member_id;
  end if;
end;
$$;

create or replace function public.leave_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_auth();
  v_m public.challenge_members;
  v_other_admins integer;
begin
  select * into v_m from public.challenge_members where challenge_id = p_challenge_id and user_id = v_uid;
  if v_m.id is null then
    return;
  end if;
  if v_m.role = 'admin' then
    select count(*) into v_other_admins from public.challenge_members
     where challenge_id = p_challenge_id and role = 'admin' and status = 'active' and user_id <> v_uid;
    if v_other_admins = 0 then
      raise exception 'Eres el único administrador. Cancela el reto o nombra otro administrador antes de salir' using errcode = '42501';
    end if;
  end if;
  if v_m.status = 'pending' then
    delete from public.challenge_members where id = v_m.id;
  else
    update public.challenge_members set status = 'left' where id = v_m.id;
  end if;
end;
$$;

create or replace function public.set_member_role(p_member_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.challenge_members;
  v_owner uuid;
begin
  perform public.require_auth();
  if p_role not in ('admin', 'participant') then
    raise exception 'Rol inválido' using errcode = '22023';
  end if;
  select * into v_m from public.challenge_members where id = p_member_id;
  if v_m.id is null or not public.is_challenge_admin(v_m.challenge_id) or v_m.status <> 'active' then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select owner_id into v_owner from public.challenges where id = v_m.challenge_id;
  if v_m.user_id = v_owner and p_role <> 'admin' then
    raise exception 'El creador del reto siempre es administrador' using errcode = '42501';
  end if;
  update public.challenge_members set role = p_role where id = p_member_id;
end;
$$;

create or replace function public.cancel_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_auth();
  if not public.is_challenge_admin(p_challenge_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  perform set_config('retofit.internal', 'on', true);
  update public.challenges set status = 'cancelled', finished_at = now()
   where id = p_challenge_id and status in ('pending', 'active');
  update public.challenge_invitations set is_active = false where challenge_id = p_challenge_id;
  perform set_config('retofit.internal', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lecturas agregadas
-- ---------------------------------------------------------------------------

create or replace function public.list_my_challenges()
returns table (
  id uuid,
  name text,
  description text,
  cover_url text,
  start_date date,
  end_date date,
  timezone text,
  status text,
  ranking_criterion text,
  max_participants integer,
  member_count integer,
  my_member_id uuid,
  my_role text,
  my_status text,
  pending_requests integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.description, c.cover_url, c.start_date, c.end_date, c.timezone, c.status,
         c.ranking_criterion, c.max_participants,
         (select count(*)::integer from public.challenge_members x where x.challenge_id = c.id and x.status = 'active'),
         m.id, m.role, m.status,
         case when m.role = 'admin'
              then (select count(*)::integer from public.challenge_members x where x.challenge_id = c.id and x.status = 'pending')
              else 0 end
  from public.challenge_members m
  join public.challenges c on c.id = m.challenge_id
  where m.user_id = auth.uid()
    and m.status in ('active', 'pending')
  order by
    case c.status when 'active' then 0 when 'pending' then 1 else 2 end,
    c.start_date desc;
$$;

create or replace function public.list_challenge_members(p_challenge_id uuid)
returns table (
  member_id uuid,
  user_id uuid,
  display_name text,
  avatar_url text,
  role text,
  status text,
  joined_at timestamptz,
  total_points integer,
  is_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.is_challenge_admin(p_challenge_id);
begin
  if not (public.is_challenge_member(p_challenge_id) or v_admin) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
  select m.id, m.user_id, p.display_name, p.avatar_url, m.role, m.status, m.joined_at, m.total_points,
         m.user_id = auth.uid()
  from public.challenge_members m
  join public.profiles p on p.id = m.user_id
  where m.challenge_id = p_challenge_id
    and (m.status = 'active' or (v_admin and m.status = 'pending'))
  order by m.status desc, m.role, p.display_name;
end;
$$;

-- El código solo lo ve el administrador.
create or replace function public.get_invite_code(p_challenge_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select i.code
  from public.challenge_invitations i
  where i.challenge_id = p_challenge_id
    and i.kind = 'code'
    and i.is_active
    and public.is_challenge_admin(p_challenge_id)
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Storage: el administrador puede listar las portadas de su reto (para reemplazarlas y borrar las anteriores).
-- La lectura pública de la imagen ya la da el bucket público.
-- ---------------------------------------------------------------------------

create policy covers_select_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'challenge-covers'
         and public.is_challenge_admin(((storage.foldername(name))[1])::uuid));

-- ---------------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------------

revoke execute on function
  public.challenge_today(text),
  public.normalize_invite_code(text),
  public.require_auth(),
  public.refresh_challenge_statuses(uuid),
  public.sync_my_challenge_statuses(),
  public.create_challenge(text, date, date, text, text, integer, boolean, text, smallint, text, text[], text, jsonb, boolean),
  public.preview_challenge_by_code(text),
  public.join_challenge(text),
  public.regenerate_invite_code(uuid),
  public.approve_member(uuid),
  public.remove_member(uuid),
  public.leave_challenge(uuid),
  public.set_member_role(uuid, text),
  public.cancel_challenge(uuid),
  public.list_my_challenges(),
  public.list_challenge_members(uuid),
  public.get_invite_code(uuid)
from public, anon;

grant execute on function
  public.challenge_today(text),
  public.normalize_invite_code(text),
  public.sync_my_challenge_statuses(),
  public.create_challenge(text, date, date, text, text, integer, boolean, text, smallint, text, text[], text, jsonb, boolean),
  public.preview_challenge_by_code(text),
  public.join_challenge(text),
  public.regenerate_invite_code(uuid),
  public.approve_member(uuid),
  public.remove_member(uuid),
  public.leave_challenge(uuid),
  public.set_member_role(uuid, text),
  public.cancel_challenge(uuid),
  public.list_my_challenges(),
  public.list_challenge_members(uuid),
  public.get_invite_code(uuid)
to authenticated;

-- refresh_challenge_statuses (todos los retos) solo para el programador de tareas.
grant execute on function public.refresh_challenge_statuses(uuid) to service_role;

-- Programación diaria con pg_cron cuando está disponible (Supabase lo incluye).
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('retofit-refresh-statuses', '*/30 * * * *', 'select public.refresh_challenge_statuses()');
  end if;
exception when others then
  raise notice 'pg_cron no disponible: los estados se actualizan al abrir la app (%).', sqlerrm;
end;
$$;
