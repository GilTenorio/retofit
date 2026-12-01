-- RetoFit · Migración 0001: esquema base
-- Todas las fechas se guardan en UTC (timestamptz). Los días de calendario (local_day)
-- se calculan en la zona horaria del reto. Todos los pesos se guardan en kilogramos.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: datos personales del usuario (1:1 con auth.users)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  display_name   text not null check (char_length(btrim(display_name)) between 1 and 60),
  avatar_url     text check (avatar_url is null or char_length(avatar_url) <= 1000),
  locale         text not null default 'es-MX' check (locale in ('es-MX', 'en')),
  weight_unit    text not null default 'kg' check (weight_unit in ('kg', 'lb')),
  height_cm      numeric(5, 1) check (height_cm is null or height_cm between 50 and 260),
  theme          text not null default 'system' check (theme in ('system', 'light', 'dark')),
  is_superadmin  boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- challenges: retos
-- ---------------------------------------------------------------------------

create table public.challenges (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid references public.profiles (id) on delete set null,
  name                  text not null check (char_length(btrim(name)) between 3 and 80),
  description           text not null default '' check (char_length(description) <= 2000),
  cover_url             text check (cover_url is null or char_length(cover_url) <= 1000),
  start_date            date not null,
  end_date              date not null,
  timezone              text not null default 'America/Mexico_City',
  max_participants      integer not null default 50 check (max_participants between 2 and 500),
  requires_approval     boolean not null default false,
  log_frequency         text not null default 'daily' check (log_frequency in ('daily', 'weekly')),
  weigh_in_weekday      smallint check (weigh_in_weekday is null or weigh_in_weekday between 1 and 7),
  ranking_criterion     text not null default 'progress' check (ranking_criterion in ('progress', 'points')),
  modes                 text[] not null default array['individual_goal', 'points']::text[]
                          check (modes <@ array['individual_goal', 'consistency', 'habits', 'group_goal', 'points', 'goal_percentage']::text[]
                                 and cardinality(modes) >= 1),
  rules                 text not null default '' check (char_length(rules) <= 4000),
  points_config         jsonb not null default '{"weightLog":10,"habitCompleted":5,"weekCompleted":50,"milestoneHalfway":100,"goalReached":200}'::jsonb,
  allow_weight_sharing  boolean not null default true,
  status                text not null default 'pending' check (status in ('pending', 'active', 'finished', 'cancelled')),
  finished_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint challenges_dates_chk check (end_date > start_date),
  constraint challenges_weekly_day_chk check (log_frequency = 'daily' or weigh_in_weekday is not null),
  constraint challenges_points_config_chk check (jsonb_typeof(points_config) = 'object')
);

create index challenges_owner_idx on public.challenges (owner_id);
create index challenges_status_idx on public.challenges (status, start_date, end_date);

-- ---------------------------------------------------------------------------
-- challenge_members: pertenencia de un usuario a un reto
-- ---------------------------------------------------------------------------

create table public.challenge_members (
  id                       uuid primary key default gen_random_uuid(),
  challenge_id             uuid not null references public.challenges (id) on delete cascade,
  user_id                  uuid not null references public.profiles (id) on delete cascade,
  role                     text not null default 'participant' check (role in ('admin', 'participant')),
  status                   text not null default 'active' check (status in ('pending', 'active', 'left', 'removed')),
  share_weight             boolean not null default false,
  share_weight_with_admin  boolean not null default false,
  total_points             integer not null default 0 check (total_points >= 0),
  final_rank               integer check (final_rank is null or final_rank >= 1),
  joined_at                timestamptz not null default now(),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint challenge_members_unique unique (challenge_id, user_id)
);

create index challenge_members_user_idx on public.challenge_members (user_id, status);
create index challenge_members_challenge_idx on public.challenge_members (challenge_id, status);

-- ---------------------------------------------------------------------------
-- challenge_invitations: códigos y enlaces de invitación (solo visibles al admin)
-- ---------------------------------------------------------------------------

create table public.challenge_invitations (
  id            uuid primary key default gen_random_uuid(),
  challenge_id  uuid not null references public.challenges (id) on delete cascade,
  kind          text not null default 'code' check (kind in ('code', 'email')),
  code          text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  email         text check (email is null or position('@' in email) > 1),
  created_by    uuid references public.profiles (id) on delete set null,
  is_active     boolean not null default true,
  expires_at    timestamptz,
  accepted_by   uuid references public.profiles (id) on delete set null,
  accepted_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint challenge_invitations_email_chk check (kind = 'code' or email is not null)
);

-- Un solo código general activo por reto.
create unique index challenge_invitations_active_code_idx
  on public.challenge_invitations (challenge_id)
  where kind = 'code' and is_active;

-- ---------------------------------------------------------------------------
-- participant_goals: objetivo personal por reto
-- ---------------------------------------------------------------------------

create table public.participant_goals (
  id                uuid primary key default gen_random_uuid(),
  member_id         uuid not null unique references public.challenge_members (id) on delete cascade,
  start_weight_kg   numeric(5, 2) not null check (start_weight_kg between 20 and 400),
  target_weight_kg  numeric(5, 2) not null check (target_weight_kg between 20 and 400),
  start_date        date not null,
  target_date       date not null,
  weekly_target_kg  numeric(4, 2) check (weekly_target_kg is null or weekly_target_kg between 0 and 5),
  locked_at         timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint participant_goals_target_chk check (target_weight_kg < start_weight_kg),
  constraint participant_goals_dates_chk check (target_date > start_date)
);

-- ---------------------------------------------------------------------------
-- weight_records: registros de peso
-- ---------------------------------------------------------------------------

create table public.weight_records (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.challenge_members (id) on delete cascade,
  weight_kg    numeric(5, 2) not null check (weight_kg between 20 and 400),
  recorded_at  timestamptz not null default now(),
  local_day    date not null,
  note         text check (note is null or char_length(note) <= 500),
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index weight_records_member_idx on public.weight_records (member_id, recorded_at desc) where deleted_at is null;
create index weight_records_member_day_idx on public.weight_records (member_id, local_day);

-- ---------------------------------------------------------------------------
-- body_measurements: medidas corporales opcionales
-- ---------------------------------------------------------------------------

create table public.body_measurements (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.challenge_members (id) on delete cascade,
  measured_at  timestamptz not null default now(),
  local_day    date not null,
  waist_cm     numeric(5, 1) check (waist_cm is null or waist_cm between 20 and 300),
  hip_cm       numeric(5, 1) check (hip_cm is null or hip_cm between 20 and 300),
  chest_cm     numeric(5, 1) check (chest_cm is null or chest_cm between 20 and 300),
  arm_cm       numeric(5, 1) check (arm_cm is null or arm_cm between 5 and 150),
  thigh_cm     numeric(5, 1) check (thigh_cm is null or thigh_cm between 10 and 200),
  note         text check (note is null or char_length(note) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index body_measurements_member_idx on public.body_measurements (member_id, measured_at desc);

-- ---------------------------------------------------------------------------
-- habits y habit_records: hábitos del reto o personales
-- ---------------------------------------------------------------------------

create table public.habits (
  id            uuid primary key default gen_random_uuid(),
  challenge_id  uuid references public.challenges (id) on delete cascade,
  member_id     uuid references public.challenge_members (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 2 and 80),
  description   text not null default '' check (char_length(description) <= 500),
  icon          text not null default 'checkmark-circle-outline',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint habits_scope_chk check ((challenge_id is not null) <> (member_id is not null))
);

create index habits_challenge_idx on public.habits (challenge_id) where challenge_id is not null;
create index habits_member_idx on public.habits (member_id) where member_id is not null;

create table public.habit_records (
  id          uuid primary key default gen_random_uuid(),
  habit_id    uuid not null references public.habits (id) on delete cascade,
  member_id   uuid not null references public.challenge_members (id) on delete cascade,
  local_day   date not null,
  completed   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint habit_records_unique unique (habit_id, member_id, local_day)
);

create index habit_records_member_idx on public.habit_records (member_id, local_day);

-- ---------------------------------------------------------------------------
-- rewards, reward_rules, reward_assignments: recompensas personalizables
-- ---------------------------------------------------------------------------

create table public.rewards (
  id                   uuid primary key default gen_random_uuid(),
  challenge_id         uuid not null references public.challenges (id) on delete cascade,
  name                 text not null check (char_length(btrim(name)) between 2 and 80),
  description          text not null default '' check (char_length(description) <= 1000),
  icon                 text not null default 'gift-outline',
  image_url            text check (image_url is null or char_length(image_url) <= 1000),
  type                 text not null check (type in ('money', 'gift_card', 'product', 'experience', 'recognition', 'virtual_trophy', 'surprise', 'custom')),
  monetary_value       numeric(12, 2) check (monetary_value is null or monetary_value >= 0),
  currency             text not null default 'MXN' check (currency ~ '^[A-Z]{3}$'),
  quantity             integer not null default 1 check (quantity between 1 and 1000),
  delivery_date        date,
  eligible_member_ids  uuid[],
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index rewards_challenge_idx on public.rewards (challenge_id);

create table public.reward_rules (
  id              uuid primary key default gen_random_uuid(),
  reward_id       uuid not null references public.rewards (id) on delete cascade,
  condition_type  text not null check (condition_type in ('rank_position', 'goal_reached', 'progress_percent', 'points_total', 'habits_count', 'streak', 'group_goal', 'manual')),
  params          jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index reward_rules_reward_idx on public.reward_rules (reward_id);

create table public.reward_assignments (
  id            uuid primary key default gen_random_uuid(),
  reward_id     uuid not null references public.rewards (id) on delete cascade,
  member_id     uuid not null references public.challenge_members (id) on delete cascade,
  status        text not null default 'earned' check (status in ('locked', 'available', 'earned', 'pending_delivery', 'delivered')),
  earned_at     timestamptz,
  delivered_at  timestamptz,
  assigned_by   uuid references public.profiles (id) on delete set null,
  note          text check (note is null or char_length(note) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint reward_assignments_unique unique (reward_id, member_id)
);

create index reward_assignments_member_idx on public.reward_assignments (member_id);

-- ---------------------------------------------------------------------------
-- achievements y user_achievements: insignias
-- ---------------------------------------------------------------------------

create table public.achievements (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[a-z0-9_]{3,40}$'),
  icon         text not null,
  points       integer not null default 0 check (points >= 0),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.user_achievements (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  achievement_id  uuid not null references public.achievements (id) on delete cascade,
  challenge_id    uuid references public.challenges (id) on delete cascade,
  unlocked_at     timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint user_achievements_unique unique nulls not distinct (user_id, achievement_id, challenge_id)
);

create index user_achievements_user_idx on public.user_achievements (user_id);

-- ---------------------------------------------------------------------------
-- points_transactions: libro mayor de puntos (solo lo escribe el backend)
-- ---------------------------------------------------------------------------

create table public.points_transactions (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.challenge_members (id) on delete cascade,
  reason      text not null check (reason in ('weight_log', 'habit', 'week_completed', 'milestone', 'goal_reached', 'manual')),
  points      integer not null check (points <> 0),
  local_day   date not null,
  source_id   uuid,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Evita puntos ilimitados por registros repetidos en el mismo día o semana.
create unique index points_once_per_day_idx
  on public.points_transactions (member_id, reason, local_day)
  where reason in ('weight_log', 'week_completed');
create unique index points_habit_once_per_day_idx
  on public.points_transactions (member_id, source_id, local_day)
  where reason = 'habit';
-- Hitos y objetivo se otorgan una sola vez por participante.
create unique index points_once_per_member_idx
  on public.points_transactions (member_id, reason)
  where reason in ('milestone', 'goal_reached');
create index points_transactions_member_idx on public.points_transactions (member_id, created_at desc);

-- ---------------------------------------------------------------------------
-- notifications: avisos dentro de la app
-- ---------------------------------------------------------------------------

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null check (char_length(type) between 3 and 60),
  payload     jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- audit_logs: historial de cambios que afectan una competencia (inmutable)
-- ---------------------------------------------------------------------------

create table public.audit_logs (
  id               uuid primary key default gen_random_uuid(),
  actor_id         uuid references public.profiles (id) on delete set null,
  subject_user_id  uuid references public.profiles (id) on delete cascade,
  challenge_id     uuid references public.challenges (id) on delete cascade,
  table_name       text not null,
  record_id        uuid not null,
  action           text not null check (action in ('insert', 'update', 'delete')),
  old_data         jsonb,
  new_data         jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index audit_logs_challenge_idx on public.audit_logs (challenge_id, created_at desc);
create index audit_logs_subject_idx on public.audit_logs (subject_user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers updated_at
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'challenges', 'challenge_members', 'challenge_invitations', 'participant_goals',
    'weight_records', 'body_measurements', 'habits', 'habit_records', 'rewards', 'reward_rules',
    'reward_assignments', 'achievements', 'user_achievements', 'points_transactions',
    'notifications', 'audit_logs'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;
