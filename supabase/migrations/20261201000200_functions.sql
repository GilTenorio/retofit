-- RetoFit · Migración 0002: funciones auxiliares, triggers de integridad y auditoría.
-- Las funciones security definer fijan search_path vacío y califican cada objeto.

-- ---------------------------------------------------------------------------
-- Funciones auxiliares usadas por las políticas RLS
-- ---------------------------------------------------------------------------

create or replace function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_superadmin from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.is_challenge_member(p_challenge_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.challenge_members m
    where m.challenge_id = p_challenge_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.is_challenge_admin(p_challenge_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.challenge_members m
    where m.challenge_id = p_challenge_id
      and m.user_id = auth.uid()
      and m.role = 'admin'
      and m.status = 'active'
  );
$$;

create or replace function public.member_user_id(p_member_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.challenge_members m where m.id = p_member_id;
$$;

create or replace function public.member_challenge_id(p_member_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.challenge_id from public.challenge_members m where m.id = p_member_id;
$$;

create or replace function public.is_own_member(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.challenge_members m where m.id = p_member_id and m.user_id = auth.uid());
$$;

-- ¿Puede el usuario actual ver datos de salud (peso, medidas, objetivo) de este miembro?
-- Dueño siempre. Grupo solo si el miembro comparte y el reto lo permite.
-- Admin solo si el miembro lo autorizó. El superadmin NO tiene acceso por ser superadmin.
create or replace function public.can_view_member_health(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.challenge_members target
    join public.challenges c on c.id = target.challenge_id
    where target.id = p_member_id
      and (
        target.user_id = auth.uid()
        or (
          target.status = 'active'
          and target.share_weight
          and c.allow_weight_sharing
          and public.is_challenge_member(target.challenge_id)
        )
        or (
          target.share_weight_with_admin
          and public.is_challenge_admin(target.challenge_id)
        )
      )
  );
$$;

-- ¿Comparte el usuario actual al menos un reto activo con otro usuario?
create or replace function public.shares_challenge_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.challenge_members me
    join public.challenge_members other on other.challenge_id = me.challenge_id
    where me.user_id = auth.uid()
      and me.status in ('active', 'pending')
      and other.user_id = p_user_id
      and other.status in ('active', 'pending')
  );
$$;

-- ---------------------------------------------------------------------------
-- Alta automática del perfil al registrarse
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_locale text;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'usuario'), '@', 1)
  );
  v_locale := case when new.raw_user_meta_data ->> 'locale' = 'en' then 'en' else 'es-MX' end;

  insert into public.profiles (id, display_name, avatar_url, locale)
  values (
    new.id,
    left(v_name, 60),
    new.raw_user_meta_data ->> 'avatar_url',
    v_locale
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Solo un superadmin puede otorgar o retirar el rol de superadmin.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_superadmin is distinct from old.is_superadmin
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_superadmin() then
    raise exception 'No autorizado para cambiar el rol de superadministrador' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- ---------------------------------------------------------------------------
-- Generación de códigos de invitación (8 caracteres, sin O/0/I/1)
-- ---------------------------------------------------------------------------

create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  v_code text;
  i int;
begin
  loop
    bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      v_code := v_code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.challenge_invitations ci where ci.code = v_code);
  end loop;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Validaciones de retos
-- ---------------------------------------------------------------------------

create or replace function public.validate_challenge()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names tz where tz.name = new.timezone) then
    raise exception 'Zona horaria inválida: %', new.timezone using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' and old.status <> 'pending' and coalesce(auth.role(), '') <> 'service_role'
     and current_setting('retofit.internal', true) is distinct from 'on' then
    -- Una vez iniciado, no se pueden cambiar las reglas de competencia.
    if new.start_date is distinct from old.start_date
       or new.points_config is distinct from old.points_config
       or new.ranking_criterion is distinct from old.ranking_criterion
       or new.log_frequency is distinct from old.log_frequency
       or new.weigh_in_weekday is distinct from old.weigh_in_weekday
       or new.timezone is distinct from old.timezone then
      raise exception 'Las reglas de competencia no se pueden cambiar después de iniciar el reto' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and coalesce(auth.role(), '') <> 'service_role'
     and current_setting('retofit.internal', true) is distinct from 'on' then
    raise exception 'El estado del reto solo cambia mediante funciones del sistema' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger challenges_validate
  before insert or update on public.challenges
  for each row execute function public.validate_challenge();

-- ---------------------------------------------------------------------------
-- Registros de peso: día local, ventana de captura y ventana de edición de 48 h
-- ---------------------------------------------------------------------------

create or replace function public.prepare_weight_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_status text;
  v_member_status text;
  v_internal boolean := coalesce(auth.role(), '') = 'service_role'
                        or current_setting('retofit.internal', true) = 'on';
begin
  select c.timezone, c.status, m.status
    into v_tz, v_status, v_member_status
  from public.challenge_members m
  join public.challenges c on c.id = m.challenge_id
  where m.id = new.member_id;

  if tg_op = 'INSERT' then
    if not v_internal then
      if v_status <> 'active' or v_member_status <> 'active' then
        raise exception 'Solo puedes registrar avances en retos activos' using errcode = '42501';
      end if;
      if new.recorded_at > now() + interval '5 minutes' then
        raise exception 'La fecha del registro no puede estar en el futuro' using errcode = '22023';
      end if;
      if new.recorded_at < now() - interval '7 days' then
        raise exception 'Solo puedes registrar avances de los últimos 7 días' using errcode = '22023';
      end if;
    end if;
    new.local_day := (new.recorded_at at time zone v_tz)::date;
  else
    if not v_internal then
      if new.member_id is distinct from old.member_id or new.recorded_at is distinct from old.recorded_at then
        raise exception 'No se puede cambiar el participante ni la fecha de un registro' using errcode = '42501';
      end if;
      if old.created_at < now() - interval '48 hours' then
        raise exception 'El registro ya no se puede editar (más de 48 horas)' using errcode = '42501';
      end if;
    end if;
    new.local_day := (new.recorded_at at time zone v_tz)::date;
  end if;
  return new;
end;
$$;

create trigger weight_records_prepare
  before insert or update on public.weight_records
  for each row execute function public.prepare_weight_record();

create or replace function public.prepare_body_measurement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
begin
  select c.timezone into v_tz
  from public.challenge_members m
  join public.challenges c on c.id = m.challenge_id
  where m.id = new.member_id;
  new.local_day := (new.measured_at at time zone v_tz)::date;
  return new;
end;
$$;

create trigger body_measurements_prepare
  before insert or update on public.body_measurements
  for each row execute function public.prepare_body_measurement();

-- ---------------------------------------------------------------------------
-- Objetivos: bloqueados cuando el reto inicia (solo el admin puede desbloquear)
-- ---------------------------------------------------------------------------

create or replace function public.protect_participant_goal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or current_setting('retofit.internal', true) = 'on' then
    return new;
  end if;
  if old.locked_at is not null and (
       new.start_weight_kg is distinct from old.start_weight_kg
    or new.target_weight_kg is distinct from old.target_weight_kg
    or new.start_date is distinct from old.start_date
    or new.target_date is distinct from old.target_date
    or new.locked_at is distinct from old.locked_at) then
    raise exception 'El objetivo está bloqueado porque el reto ya inició' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger participant_goals_protect
  before update on public.participant_goals
  for each row execute function public.protect_participant_goal();

-- ---------------------------------------------------------------------------
-- Auditoría de cambios que afectan una competencia
-- ---------------------------------------------------------------------------

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(coalesce(new, old));
  v_challenge uuid;
  v_subject uuid;
  v_member uuid;
begin
  case tg_table_name
    when 'challenges' then
      v_challenge := (v_row ->> 'id')::uuid;
    when 'challenge_members' then
      v_challenge := (v_row ->> 'challenge_id')::uuid;
      v_subject := (v_row ->> 'user_id')::uuid;
    when 'rewards' then
      v_challenge := (v_row ->> 'challenge_id')::uuid;
    when 'reward_rules' then
      select r.challenge_id into v_challenge from public.rewards r where r.id = (v_row ->> 'reward_id')::uuid;
    else
      v_member := (v_row ->> 'member_id')::uuid;
      select m.challenge_id, m.user_id into v_challenge, v_subject
      from public.challenge_members m where m.id = v_member;
  end case;

  insert into public.audit_logs (actor_id, subject_user_id, challenge_id, table_name, record_id, action, old_data, new_data)
  values (
    auth.uid(),
    v_subject,
    v_challenge,
    tg_table_name,
    (v_row ->> 'id')::uuid,
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end;
$$;

create trigger weight_records_audit
  after update or delete on public.weight_records
  for each row execute function public.write_audit_log();
create trigger participant_goals_audit
  after update or delete on public.participant_goals
  for each row execute function public.write_audit_log();
create trigger challenges_audit
  after update on public.challenges
  for each row execute function public.write_audit_log();
create trigger challenge_members_audit
  after update of role, status, final_rank on public.challenge_members
  for each row execute function public.write_audit_log();
create trigger rewards_audit
  after insert or update or delete on public.rewards
  for each row execute function public.write_audit_log();
create trigger reward_rules_audit
  after insert or update or delete on public.reward_rules
  for each row execute function public.write_audit_log();
create trigger reward_assignments_audit
  after insert or update or delete on public.reward_assignments
  for each row execute function public.write_audit_log();
