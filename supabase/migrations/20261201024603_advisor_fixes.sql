-- RetoFit: correcciones de los advisors de Supabase (`supabase db advisors`).
-- Seguridad: sin vistas SECURITY DEFINER y search_path fijo en todas las funciones.
-- Rendimiento: auth.uid() evaluado una vez por consulta en RLS, índices para llaves foráneas
-- y una sola política permisiva por acción.

-- ---------------------------------------------------------------------------
-- 1. public_profiles: de vista a función (la vista corría con permisos del dueño).
--    Devuelve solo nombre y avatar de mí y de quienes comparten un reto conmigo.
-- ---------------------------------------------------------------------------

drop view if exists public.public_profiles;

create or replace function public.get_public_profiles(p_ids uuid[] default null)
returns table (id uuid, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.avatar_url
  from public.profiles p
  where (select auth.uid()) is not null
    and (p.id = (select auth.uid()) or public.shares_challenge_with(p.id))
    and (p_ids is null or p.id = any (p_ids));
$$;

revoke execute on function public.get_public_profiles(uuid[]) from public, anon;
grant execute on function public.get_public_profiles(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. search_path fijo
-- ---------------------------------------------------------------------------

alter function public.set_updated_at() set search_path = '';

-- ---------------------------------------------------------------------------
-- 3. RLS: (select auth.uid()) se evalúa una sola vez por consulta (initplan).
-- ---------------------------------------------------------------------------

alter policy profiles_select_own on public.profiles
  using (id = (select auth.uid()));

alter policy profiles_update_own on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

alter policy challenges_select_members on public.challenges
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.challenge_members m
      where m.challenge_id = challenges.id
        and m.user_id = (select auth.uid())
        and m.status in ('active', 'pending')
    )
  );

alter policy members_select on public.challenge_members
  using (
    user_id = (select auth.uid())
    or (status = 'active' and public.is_challenge_member(challenge_id))
    or public.is_challenge_admin(challenge_id)
  );

alter policy members_update_own_privacy on public.challenge_members
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy user_achievements_select on public.user_achievements
  using (user_id = (select auth.uid()) or public.shares_challenge_with(user_id));

alter policy notifications_select_own on public.notifications
  using (user_id = (select auth.uid()));

alter policy notifications_update_own on public.notifications
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy audit_select on public.audit_logs
  using (
    actor_id = (select auth.uid())
    or subject_user_id = (select auth.uid())
    or (
      challenge_id is not null
      and public.is_challenge_admin(challenge_id)
      and (
        subject_user_id is null
        or exists (
          select 1 from public.challenge_members m
          where m.challenge_id = audit_logs.challenge_id
            and m.user_id = audit_logs.subject_user_id
            and m.share_weight_with_admin
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 4. reward_rules: una política por acción (antes "for all" duplicaba el SELECT).
-- ---------------------------------------------------------------------------

drop policy if exists reward_rules_write_admin on public.reward_rules;

create policy reward_rules_insert_admin on public.reward_rules
  for insert to authenticated
  with check (exists (select 1 from public.rewards r where r.id = reward_rules.reward_id and public.is_challenge_admin(r.challenge_id)));

create policy reward_rules_update_admin on public.reward_rules
  for update to authenticated
  using (exists (select 1 from public.rewards r where r.id = reward_rules.reward_id and public.is_challenge_admin(r.challenge_id)))
  with check (exists (select 1 from public.rewards r where r.id = reward_rules.reward_id and public.is_challenge_admin(r.challenge_id)));

create policy reward_rules_delete_admin on public.reward_rules
  for delete to authenticated
  using (exists (select 1 from public.rewards r where r.id = reward_rules.reward_id and public.is_challenge_admin(r.challenge_id)));

-- ---------------------------------------------------------------------------
-- 5. Índices para llaves foráneas
-- ---------------------------------------------------------------------------

create index if not exists audit_logs_actor_idx on public.audit_logs (actor_id);
create index if not exists challenge_invitations_accepted_by_idx on public.challenge_invitations (accepted_by);
create index if not exists challenge_invitations_created_by_idx on public.challenge_invitations (created_by);
create index if not exists reward_assignments_assigned_by_idx on public.reward_assignments (assigned_by);
create index if not exists rewards_created_by_idx on public.rewards (created_by);
create index if not exists user_achievements_achievement_idx on public.user_achievements (achievement_id);
create index if not exists user_achievements_challenge_idx on public.user_achievements (challenge_id);
