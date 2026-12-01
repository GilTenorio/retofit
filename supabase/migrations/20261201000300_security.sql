-- RetoFit · Migración 0003: Row Level Security, privilegios por columna, Storage y Realtime.
--
-- Principios:
--  * RLS activado en TODAS las tablas.
--  * anon no tiene acceso a ninguna tabla.
--  * authenticated solo puede escribir columnas explícitamente concedidas.
--  * Puntos, recompensas asignadas, ranking, estado del reto y membresías solo los escriben
--    funciones security definer (fases 2 a 5), nunca el cliente.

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
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end;
$$;

-- Las funciones auxiliares no deben poder invocarse sin sesión.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_superadmin(),
  public.is_challenge_member(uuid),
  public.is_challenge_admin(uuid),
  public.member_user_id(uuid),
  public.member_challenge_id(uuid),
  public.is_own_member(uuid),
  public.can_view_member_health(uuid),
  public.shares_challenge_with(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

grant update (display_name, avatar_url, locale, weight_unit, height_cm, theme) on public.profiles to authenticated;

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Vista pública mínima (nombre y avatar) para quienes comparten un reto.
-- No expone estatura ni preferencias. Se ejecuta con los permisos del dueño de la vista
-- y aplica su propio filtro.
create view public.public_profiles
with (security_barrier = true)
as
  select p.id, p.display_name, p.avatar_url
  from public.profiles p
  where p.id = auth.uid() or public.shares_challenge_with(p.id);

revoke all on public.public_profiles from anon, authenticated;
grant select on public.public_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- challenges
-- ---------------------------------------------------------------------------

create policy challenges_select_members on public.challenges
  for select to authenticated
  using (
    owner_id = auth.uid()
    or exists (
      select 1 from public.challenge_members m
      where m.challenge_id = challenges.id
        and m.user_id = auth.uid()
        and m.status in ('active', 'pending')
    )
  );

grant update (name, description, cover_url, start_date, end_date, timezone, max_participants,
              requires_approval, log_frequency, weigh_in_weekday, ranking_criterion, modes, rules,
              points_config, allow_weight_sharing)
  on public.challenges to authenticated;

create policy challenges_update_admin on public.challenges
  for update to authenticated
  using (public.is_challenge_admin(id) and status in ('pending', 'active'))
  with check (public.is_challenge_admin(id));

-- Alta de retos: mediante la función create_challenge (fase 2).

-- ---------------------------------------------------------------------------
-- challenge_members
-- ---------------------------------------------------------------------------

create policy members_select on public.challenge_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or (status = 'active' and public.is_challenge_member(challenge_id))
    or public.is_challenge_admin(challenge_id)
  );

-- El participante solo decide su privacidad.
grant update (share_weight, share_weight_with_admin) on public.challenge_members to authenticated;

create policy members_update_own_privacy on public.challenge_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Unirse, aprobar, salir y expulsar: funciones join_challenge, approve_member, leave_challenge (fase 2).

-- ---------------------------------------------------------------------------
-- challenge_invitations: solo el admin del reto las ve
-- ---------------------------------------------------------------------------

create policy invitations_select_admin on public.challenge_invitations
  for select to authenticated
  using (public.is_challenge_admin(challenge_id));

-- ---------------------------------------------------------------------------
-- participant_goals
-- ---------------------------------------------------------------------------

create policy goals_select on public.participant_goals
  for select to authenticated
  using (public.can_view_member_health(member_id));

grant insert (member_id, start_weight_kg, target_weight_kg, start_date, target_date, weekly_target_kg)
  on public.participant_goals to authenticated;
grant update (start_weight_kg, target_weight_kg, start_date, target_date, weekly_target_kg)
  on public.participant_goals to authenticated;

create policy goals_insert_own on public.participant_goals
  for insert to authenticated
  with check (public.is_own_member(member_id));

create policy goals_update_own on public.participant_goals
  for update to authenticated
  using (public.is_own_member(member_id))
  with check (public.is_own_member(member_id));

-- ---------------------------------------------------------------------------
-- weight_records
-- ---------------------------------------------------------------------------

create policy weights_select on public.weight_records
  for select to authenticated
  using (public.can_view_member_health(member_id));

grant insert (member_id, weight_kg, recorded_at, note) on public.weight_records to authenticated;
-- Borrado lógico mediante deleted_at para conservar la auditoría.
grant update (weight_kg, note, deleted_at) on public.weight_records to authenticated;

create policy weights_insert_own on public.weight_records
  for insert to authenticated
  with check (public.is_own_member(member_id));

create policy weights_update_own_48h on public.weight_records
  for update to authenticated
  using (public.is_own_member(member_id) and created_at > now() - interval '48 hours')
  with check (public.is_own_member(member_id));

-- ---------------------------------------------------------------------------
-- body_measurements
-- ---------------------------------------------------------------------------

create policy measurements_select on public.body_measurements
  for select to authenticated
  using (public.can_view_member_health(member_id));

grant insert (member_id, measured_at, waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm, note)
  on public.body_measurements to authenticated;
grant update (waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm, note) on public.body_measurements to authenticated;
grant delete on public.body_measurements to authenticated;

create policy measurements_insert_own on public.body_measurements
  for insert to authenticated
  with check (public.is_own_member(member_id));
create policy measurements_update_own on public.body_measurements
  for update to authenticated
  using (public.is_own_member(member_id))
  with check (public.is_own_member(member_id));
create policy measurements_delete_own on public.body_measurements
  for delete to authenticated
  using (public.is_own_member(member_id));

-- ---------------------------------------------------------------------------
-- habits y habit_records
-- ---------------------------------------------------------------------------

create policy habits_select on public.habits
  for select to authenticated
  using (
    (challenge_id is not null and public.is_challenge_member(challenge_id))
    or (member_id is not null and public.is_own_member(member_id))
  );

grant insert (challenge_id, member_id, name, description, icon) on public.habits to authenticated;
grant update (name, description, icon, is_active) on public.habits to authenticated;

create policy habits_insert on public.habits
  for insert to authenticated
  with check (
    (challenge_id is not null and public.is_challenge_admin(challenge_id))
    or (member_id is not null and public.is_own_member(member_id))
  );
create policy habits_update on public.habits
  for update to authenticated
  using (
    (challenge_id is not null and public.is_challenge_admin(challenge_id))
    or (member_id is not null and public.is_own_member(member_id))
  );

create policy habit_records_select on public.habit_records
  for select to authenticated
  using (public.is_own_member(member_id));

grant insert (habit_id, member_id, local_day, completed) on public.habit_records to authenticated;
grant update (completed) on public.habit_records to authenticated;

create policy habit_records_insert_own on public.habit_records
  for insert to authenticated
  with check (public.is_own_member(member_id));
create policy habit_records_update_own on public.habit_records
  for update to authenticated
  using (public.is_own_member(member_id));

-- ---------------------------------------------------------------------------
-- rewards y reward_rules: visibles para miembros, editables por el admin
-- ---------------------------------------------------------------------------

create policy rewards_select on public.rewards
  for select to authenticated
  using (public.is_challenge_member(challenge_id) or public.is_challenge_admin(challenge_id));

grant insert (challenge_id, name, description, icon, image_url, type, monetary_value, currency,
              quantity, delivery_date, eligible_member_ids)
  on public.rewards to authenticated;
grant update (name, description, icon, image_url, type, monetary_value, currency, quantity,
              delivery_date, eligible_member_ids)
  on public.rewards to authenticated;
grant delete on public.rewards to authenticated;

create policy rewards_insert_admin on public.rewards
  for insert to authenticated
  with check (public.is_challenge_admin(challenge_id));
create policy rewards_update_admin on public.rewards
  for update to authenticated
  using (public.is_challenge_admin(challenge_id))
  with check (public.is_challenge_admin(challenge_id));
create policy rewards_delete_admin on public.rewards
  for delete to authenticated
  using (public.is_challenge_admin(challenge_id));

create policy reward_rules_select on public.reward_rules
  for select to authenticated
  using (exists (
    select 1 from public.rewards r
    where r.id = reward_rules.reward_id
      and (public.is_challenge_member(r.challenge_id) or public.is_challenge_admin(r.challenge_id))
  ));

grant insert (reward_id, condition_type, params) on public.reward_rules to authenticated;
grant update (condition_type, params) on public.reward_rules to authenticated;
grant delete on public.reward_rules to authenticated;

create policy reward_rules_write_admin on public.reward_rules
  for all to authenticated
  using (exists (select 1 from public.rewards r where r.id = reward_rules.reward_id and public.is_challenge_admin(r.challenge_id)))
  with check (exists (select 1 from public.rewards r where r.id = reward_rules.reward_id and public.is_challenge_admin(r.challenge_id)));

-- reward_assignments: lectura para el grupo; escritura solo por el motor de reglas (fase 5).
create policy reward_assignments_select on public.reward_assignments
  for select to authenticated
  using (public.is_challenge_member(public.member_challenge_id(member_id))
         or public.is_challenge_admin(public.member_challenge_id(member_id)));

-- ---------------------------------------------------------------------------
-- achievements y user_achievements
-- ---------------------------------------------------------------------------

create policy achievements_select_all on public.achievements
  for select to authenticated
  using (true);

create policy user_achievements_select on public.user_achievements
  for select to authenticated
  using (user_id = auth.uid() or public.shares_challenge_with(user_id));

-- ---------------------------------------------------------------------------
-- points_transactions: el dueño y el admin del reto leen; nadie escribe desde el cliente
-- ---------------------------------------------------------------------------

create policy points_select on public.points_transactions
  for select to authenticated
  using (public.is_own_member(member_id) or public.is_challenge_admin(public.member_challenge_id(member_id)));

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

grant update (read_at) on public.notifications to authenticated;

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- audit_logs: el autor y el afectado; el admin solo si el afectado autorizó compartir con él
-- ---------------------------------------------------------------------------

create policy audit_select on public.audit_logs
  for select to authenticated
  using (
    actor_id = auth.uid()
    or subject_user_id = auth.uid()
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
-- Storage: avatares y portadas públicas; fotos de progreso privadas
-- Convención de rutas: avatars/<user_id>/..., challenge-covers/<challenge_id>/..., progress-photos/<user_id>/...
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('challenge-covers', 'challenge-covers', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']),
  ('progress-photos', 'progress-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy avatars_write_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy covers_write_admin on storage.objects
  for insert to authenticated
  with check (bucket_id = 'challenge-covers'
              and public.is_challenge_admin(((storage.foldername(name))[1])::uuid));
create policy covers_update_admin on storage.objects
  for update to authenticated
  using (bucket_id = 'challenge-covers'
         and public.is_challenge_admin(((storage.foldername(name))[1])::uuid));
create policy covers_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'challenge-covers'
         and public.is_challenge_admin(((storage.foldername(name))[1])::uuid));

create policy photos_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy photos_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy photos_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Realtime: el ranking se refresca con cambios de miembros y puntos (RLS aplica)
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.challenge_members, public.points_transactions, public.notifications;

-- ---------------------------------------------------------------------------
-- Catálogo de insignias (los textos viven en las traducciones de la app)
-- ---------------------------------------------------------------------------

insert into public.achievements (code, icon, points, sort_order) values
  ('first_step', 'footsteps-outline', 0, 10),
  ('week_completed', 'calendar-outline', 0, 20),
  ('streak_30', 'flame-outline', 0, 30),
  ('halfway', 'trending-down-outline', 0, 40),
  ('goal_reached', 'flag-outline', 0, 50),
  ('challenge_champion', 'trophy-outline', 0, 60),
  ('team_player', 'people-outline', 0, 70)
on conflict (code) do nothing;
