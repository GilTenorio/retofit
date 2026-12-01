-- RetoFit · Fase 6: exportar mis datos y preparar la eliminación de la cuenta.
--  * export_my_data(): todo lo mío en un JSON (lo llama el cliente; solo devuelve datos propios).
--  * prepare_account_deletion(user): la llama la Edge Function delete-account con la llave de servicio
--    antes de borrar al usuario. Pasa la administración de sus retos a otra persona o cancela los
--    retos que se quedarían sin nadie. Al borrar auth.users, todo lo demás se borra en cascada.

-- ---------------------------------------------------------------------------
-- Exportar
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
    'version', 1,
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
        'habitRecords', coalesce((select jsonb_agg(to_jsonb(h)) from public.habit_records h where h.member_id = m.id), '[]'::jsonb),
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
-- Antes de eliminar la cuenta
-- ---------------------------------------------------------------------------

create or replace function public.prepare_account_deletion(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_next public.challenge_members;
  v_handed integer := 0;
  v_cancelled integer := 0;
begin
  perform set_config('retofit.internal', 'on', true);

  for r in
    select m.challenge_id, c.owner_id, c.status, c.name
      from public.challenge_members m join public.challenges c on c.id = m.challenge_id
     where m.user_id = p_user_id and m.role = 'admin' and m.status = 'active'
  loop
    -- ¿Hay otro admin activo? Si no, el participante activo más antiguo pasa a ser admin.
    select * into v_next from public.challenge_members x
     where x.challenge_id = r.challenge_id and x.user_id <> p_user_id and x.status = 'active'
     order by (x.role = 'admin') desc, x.joined_at, x.id
     limit 1;

    if v_next.id is not null then
      if v_next.role <> 'admin' then
        update public.challenge_members set role = 'admin' where id = v_next.id;
        insert into public.notifications (user_id, type, payload)
        values (v_next.user_id, 'admin_handover', jsonb_build_object('challengeId', r.challenge_id, 'challengeName', r.name));
        v_handed := v_handed + 1;
      end if;
      if r.owner_id = p_user_id then
        update public.challenges set owner_id = v_next.user_id where id = r.challenge_id;
      end if;
    elsif r.status in ('pending', 'active') then
      -- Nadie más en el reto: se cancela.
      update public.challenges set status = 'cancelled', finished_at = now() where id = r.challenge_id;
      update public.challenge_invitations set is_active = false where challenge_id = r.challenge_id;
      v_cancelled := v_cancelled + 1;
    end if;
    v_next := null;
  end loop;

  perform set_config('retofit.internal', 'off', true);
  return jsonb_build_object('handedOver', v_handed, 'cancelled', v_cancelled);
end;
$$;

-- ---------------------------------------------------------------------------
-- Bitácora: al borrar en cascada (reto o cuenta) no se escribe nada de lo que se está borrando.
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

  if tg_op = 'DELETE' and (
       (v_challenge is not null and not exists (select 1 from public.challenges c where c.id = v_challenge))
    or (v_subject is not null and not exists (select 1 from public.profiles p where p.id = v_subject))
    or (v_member is not null and v_challenge is null)
  ) then
    return null;
  end if;

  insert into public.audit_logs (actor_id, subject_user_id, challenge_id, table_name, record_id, action, old_data, new_data)
  values (
    (select p.id from public.profiles p where p.id = auth.uid()),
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

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- Solo la Edge Function (llave de servicio) prepara una eliminación.
revoke execute on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
