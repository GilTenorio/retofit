-- Datos de demostración SOLO para desarrollo local (`npx supabase db reset`).
-- Nunca ejecutes este archivo en el proyecto de producción.
--
-- Usuarios (contraseña para todos: Demo1234):
--   ana@demo.local   administradora del "Reto Primavera" (activo)
--   beto@demo.local  participante, comparte su peso con el grupo
--   carla@demo.local participante, peso privado
--   dario@demo.local sin retos (para probar unirse con el código GRUP2345); es superadministrador

do $$
declare
  v_users jsonb := '[
    {"id":"11111111-1111-4111-8111-111111111111","email":"ana@demo.local","name":"Ana"},
    {"id":"22222222-2222-4222-8222-222222222222","email":"beto@demo.local","name":"Beto"},
    {"id":"33333333-3333-4333-8333-333333333333","email":"carla@demo.local","name":"Carla"},
    {"id":"44444444-4444-4444-8444-444444444444","email":"dario@demo.local","name":"Darío"}
  ]';
  u jsonb;
begin
  for u in select * from jsonb_array_elements(v_users) loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', (u->>'id')::uuid, 'authenticated', 'authenticated', u->>'email',
      extensions.crypt('Demo1234', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', u->>'name'), now(), now(),
      '', '', '', ''
    ) on conflict (id) do nothing;

    insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), u->>'id', (u->>'id')::uuid,
      jsonb_build_object('sub', u->>'id', 'email', u->>'email', 'email_verified', true),
      'email', now(), now(), now()
    ) on conflict do nothing;
  end loop;
end;
$$;

select set_config('retofit.internal', 'on', false);

insert into public.challenges (id, owner_id, name, description, start_date, end_date, timezone, max_participants,
                               ranking_criterion, rules, status)
values (
  'aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Reto Primavera',
  'Ocho semanas para crear hábitos y llegar a nuestras metas, cada quien a su ritmo.',
  (now() at time zone 'America/Mexico_City')::date - 14, (now() at time zone 'America/Mexico_City')::date + 42,
  'America/Mexico_City', 20, 'progress',
  'Pésate una vez al día, en ayunas. El ranking usa el % de avance hacia tu meta personal.', 'active'
) on conflict (id) do nothing;

insert into public.challenge_invitations (challenge_id, kind, code, created_by)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'code', 'GRUP2345', '11111111-1111-4111-8111-111111111111')
on conflict do nothing;

insert into public.challenge_members (id, challenge_id, user_id, role, status, share_weight, joined_at) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'admin', 'active', false, now() - interval '15 days'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'participant', 'active', true, now() - interval '15 days'),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'participant', 'active', false, now() - interval '15 days')
on conflict do nothing;

insert into public.participant_goals (member_id, start_weight_kg, target_weight_kg, start_date, target_date, locked_at)
select m.id, g.start_kg, g.target_kg, c.start_date, c.end_date, now()
from (values
  ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 78.0, 72.0),
  ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 96.5, 88.0),
  ('bbbbbbbb-0000-4000-8000-000000000003'::uuid, 68.0, 64.0)
) as g(member_id, start_kg, target_kg)
join public.challenge_members m on m.id = g.member_id
join public.challenges c on c.id = m.challenge_id
on conflict (member_id) do nothing;

-- Dos semanas de registros con una tendencia suave a la baja.
insert into public.weight_records (member_id, weight_kg, recorded_at, local_day, created_at, updated_at)
select g.member_id,
       round((g.start_kg - d * g.rate + (random() - 0.5) * 0.4)::numeric, 1),
       now() - make_interval(days => 14 - d),
       ((now() - make_interval(days => 14 - d)) at time zone 'America/Mexico_City')::date,
       now() - make_interval(days => 14 - d),
       now() - make_interval(days => 14 - d)
from (values
  ('bbbbbbbb-0000-4000-8000-000000000001'::uuid, 78.0, 0.09),
  ('bbbbbbbb-0000-4000-8000-000000000002'::uuid, 96.5, 0.14),
  ('bbbbbbbb-0000-4000-8000-000000000003'::uuid, 68.0, 0.05)
) as g(member_id, start_kg, rate)
cross join generate_series(0, 13) as d
where d % 2 = 0 or g.member_id <> 'bbbbbbbb-0000-4000-8000-000000000003';

-- Premios de ejemplo (fase 5): se ganan solos con evaluate_challenge_rewards.
insert into public.rewards (id, challenge_id, name, description, icon, type, monetary_value, currency, quantity, created_by)
select v.id, 'aaaaaaaa-0000-4000-8000-000000000001', v.name, v.description, v.icon, v.type, v.value, 'MXN', v.quantity,
       (select owner_id from public.challenges where id = 'aaaaaaaa-0000-4000-8000-000000000001')
from (values
  ('cccccccc-0000-4000-8000-000000000001'::uuid, 'Cena para dos', 'Para quien quede en primer lugar.', 'restaurant-outline', 'experience', 1200::numeric, 1),
  ('cccccccc-0000-4000-8000-000000000002'::uuid, 'Tarjeta de regalo', 'Para los primeros dos en llegar al 25 % de su objetivo.', 'card-outline', 'gift_card', 500::numeric, 2),
  ('cccccccc-0000-4000-8000-000000000003'::uuid, 'Botella térmica', 'Por juntar 200 puntos.', 'cafe-outline', 'product', null::numeric, 4)
) as v(id, name, description, icon, type, value, quantity)
on conflict (id) do nothing;

insert into public.reward_rules (reward_id, condition_type, params) values
  ('cccccccc-0000-4000-8000-000000000001', 'rank_position', '{"position": 1}'),
  ('cccccccc-0000-4000-8000-000000000002', 'progress_percent', '{"percent": 25}'),
  ('cccccccc-0000-4000-8000-000000000003', 'points_total', '{"points": 200}');

select public.evaluate_challenge_rewards('aaaaaaaa-0000-4000-8000-000000000001');

-- Hábitos del reto (fase 7).
insert into public.habits (id, challenge_id, name, description, icon) values
  ('dddddddd-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Caminar 30 minutos', 'A tu ritmo, en uno o varios ratos.', 'walk-outline'),
  ('dddddddd-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Dormir 7 horas', '', 'moon-outline')
on conflict (id) do nothing;

-- Darío es superadministrador (para probar el panel /#/admin).
update public.profiles set is_superadmin = true where id = '44444444-4444-4444-8444-444444444444';

select set_config('retofit.internal', 'off', false);
