# Base de datos

PostgreSQL en Supabase. Identificadores `uuid`, fechas `timestamptz` en **UTC**, `created_at` y `updated_at` en
todas las tablas (trigger `set_updated_at`). Pesos en **kg** (`numeric(5,2)`). El día de calendario (`local_day`)
se calcula en la zona horaria del reto.

## Migraciones

En `supabase/migrations/`, aplicadas en orden por nombre:

| Archivo | Contenido |
| --- | --- |
| `20261201000100_schema.sql` | Las 17 tablas, claves, índices y restricciones |
| `20261201000200_functions.sql` | Funciones auxiliares para RLS, alta de perfil, códigos de invitación, validaciones, ventana de 48 h, bloqueo de objetivos y auditoría |
| `20261201000300_security.sql` | RLS en todas las tablas, privilegios por columna, buckets y políticas de Storage, publicación Realtime, catálogo de insignias |
| `20261201000400_challenges_api.sql` | API de retos (fase 2): crear, vista previa por código, unirse, aprobar, retirar, salir, roles, cancelar, listas, código de invitación y estados automáticos con pg_cron cada 30 min |
| `20261201024603_advisor_fixes.sql` | Correcciones de `supabase db advisors`: `public_profiles` pasa de vista a la función `get_public_profiles()`, `search_path` fijo, `(select auth.uid())` en RLS, índices de llaves foráneas y una política por acción en `reward_rules` |
| `20261201032222_progress_api.sql` | API de progreso (fase 3): `set_my_goal`, `unlock_goal`, `get_my_progress`; el objetivo ya no se escribe directo en la tabla |
| `20261201035441_scoring_leaderboard.sql` | Fase 4: puntos e insignias automáticos al registrar peso, `get_leaderboard` con privacidad, cierre del reto con clasificación congelada |
| `20261201042319_rewards_engine.sql` | Fase 5: premios que se ganan solos, `save_reward`, asignación manual, estados de entrega, `list_challenge_rewards` y avisos nuevos |
| `20261201045335_account_data.sql` | Fase 6: `export_my_data()`, `prepare_account_deletion()` y auditoría que tolera el borrado en cascada de una cuenta |
| `20261201055000_habits_activity.sql` | Fase 7: tabla `daily_activity`, API de hábitos, puntos por hábito, rachas y premios `habits_count` y `streak` |
| `20261201060000_photos_offline_group.sql` | Fase 8: tabla `progress_photos`, `weight_records.client_id`, meta grupal (`group_goal`) e invitaciones por correo |
| `20261201071000_periodic_rewards.sql` | Fase 9: premios por semana o por mes (`rewards.recurrence`, `reward_assignments.period_start`) |
| `20261201070000_superadmin_badges.sql` | Fase 9: insignias avanzadas, `get_my_badge_progress`, tabla `app_settings`, suspensión de cuentas y funciones `admin_*` del superadministrador |

Nunca edites una migración ya aplicada en producción: crea una nueva con `npx supabase migration new <nombre>`.
Antes de subir cambios corre `npx supabase db advisors` (con el stack local levantado) y corrige lo que reporte.

## API de retos (fase 2)

Todo cambio con reglas de negocio pasa por funciones `security definer` que validan `auth.uid()`. El cliente las
llama con `supabase.rpc(...)`.

| Función | Qué hace |
| --- | --- |
| `create_challenge(...)` | Crea el reto (inicio ≥ hoy en su zona, 7 a 366 días, máximo 20 retos abiertos por persona), te hace admin y genera el código |
| `preview_challenge_by_code(code)` | Nombre, fechas, cupo y organizador del reto antes de unirse |
| `join_challenge(code)` | Entra (`joined`) o deja solicitud (`pending`) según el reto. Valida estado, cupo, mitad del reto y expulsiones; avisa a los admins |
| `approve_member` / `remove_member` | Admin: aprobar solicitud; rechazarla o retirar a un participante (el creador no se puede retirar) |
| `set_member_role(member, role)` | Admin: nombrar o quitar administradores (el creador siempre es admin) |
| `leave_challenge(id)` | Salir del reto (el único admin no puede salir) |
| `regenerate_invite_code(id)` / `get_invite_code(id)` | Admin: nuevo código (el anterior deja de servir) / leer el actual |
| `cancel_challenge(id)` | Admin: cancela para todos |
| `list_my_challenges()` | Mis retos con conteos, mi rol y solicitudes pendientes |
| `list_challenge_members(id)` | Participantes activos (y pendientes si eres admin) con nombre, avatar y puntos; nunca pesos |
| `sync_my_challenge_statuses()` | Actualiza pendiente → activo → terminado de mis retos y bloquea objetivos al iniciar |
| `get_public_profiles(ids)` | Nombre y avatar de quienes comparten reto conmigo |

`refresh_challenge_statuses()` corre cada 30 minutos con pg_cron (solo `service_role`).

## API de progreso (fase 3)

| Función / tabla | Qué hace |
| --- | --- |
| `set_my_goal(challenge, start_kg, target_kg)` | Crea o cambia mi objetivo. Pesos de 20 a 400 kg y objetivo menor al inicial. Antes del inicio se puede cambiar; si el reto ya empezó (o te uniste tarde) queda bloqueado al guardar. Inicio = fecha de inicio del reto, o hoy si ya empezó; fin = fin del reto |
| `unlock_goal(member)` | Admin: desbloquea el objetivo de un participante para una corrección (se vuelve a bloquear al guardar) y le avisa con una notificación `goal_unlocked` |
| `get_my_progress(challenge)` | Mi objetivo, mis registros (sin borrados) con `editable` (menos de 48 h) y `edited`, y mis opciones de privacidad |
| `weight_records` (insert/update directo) | RLS y triggers validan: reto activo, fecha no futura y de máximo 7 días atrás, solo mis registros, corregir o borrar (borrado lógico) solo durante 48 h, auditoría de cada cambio |
| `challenge_members.share_weight` / `share_weight_with_admin` | Mis opciones de privacidad; mostrar kilos al grupo solo si el reto lo permite |

`insert`/`update` directos sobre `participant_goals` están revocados para `authenticated`: todo pasa por `set_my_goal`.

## Puntos, insignias y clasificación (fase 4)

Cada vez que se inserta, corrige o borra un registro de peso, el trigger `weight_records_scoring` llama a
`recalculate_member_scoring(member)`, que recalcula de forma determinista los puntos automáticos a partir de los
registros vigentes (no duplica y retira lo que ya no corresponde) y actualiza `challenge_members.total_points`.

| Motivo | Cuándo |
| --- | --- |
| `weight_log` | Un registro por día (reto diario) o por semana lunes-domingo (reto semanal) |
| `week_completed` | Diario: todos los días de esa semana que caen dentro del reto desde tu ingreso (mínimo 3). Semanal: registraste el día de pesaje |
| `milestone` / `goal_reached` | Una sola vez, al llegar al 50 % / 100 % del objetivo |
| `manual` | Ajuste del admin (fase 5); el recálculo no lo toca |

Insignias (`user_achievements`, por reto): `first_step`, `week_completed`, `streak_30` (30 días seguidos),
`halfway`, `goal_reached`; al cerrar el reto, `challenge_champion` (1.er lugar con avance o puntos) y `team_player`
(constancia ≥ 80 %). Cada insignia nueva y cada cierre generan una notificación (`achievement_unlocked`,
`challenge_finished`) que la app muestra como celebración y marca como leída.

| Función | Qué hace |
| --- | --- |
| `get_leaderboard(challenge)` | Para participantes y admins: lugar, % de avance, puntos, constancia y si tiene objetivo. `weightChangeKg` solo para ti, para quien comparte sus kilos (si el reto lo permite) o para el admin autorizado |
| `compute_challenge_ranking(challenge)` | Interna. Orden: criterio principal, el otro criterio, constancia, quien llegó antes a su marca y quien se unió antes |
| `finalize_challenge_ranking(challenge)` | Interna. La llama `refresh_challenge_statuses` al terminar el reto: guarda `final_rank` (congelado), da insignias finales y avisa a cada participante |

Constancia = días con registro / días transcurridos desde tu ingreso (semanas en retos semanales). Realtime:
la app escucha `challenge_members` del reto abierto; cada recálculo cambia `updated_at`, así que la clasificación
se refresca en los demás teléfonos en 1 a 2 segundos.

## Premios y avisos (fase 5)

Cada premio (`rewards`) tiene **una** condición (`reward_rules`) y una cantidad. El cliente ya no escribe en
`rewards` ni en `reward_rules`: todo pasa por funciones. El valor monetario es solo informativo (no hay pagos).

| Condición | Parámetro | Se gana |
| --- | --- | --- |
| `rank_position` | `position` (1–100) | Al terminar el reto, quien queda en ese lugar (`final_rank`) |
| `goal_reached` | — | En cuanto llegas al 100 % de tu objetivo |
| `progress_percent` | `percent` (1–100) | En cuanto llegas a ese % de tu objetivo |
| `points_total` | `points` (1–100 000) | En cuanto juntas esos puntos |
| `manual` | — | Lo asigna el admin |

`evaluate_member_rewards(member)` corre después de los puntos en el trigger de registros de peso, al guardar un
premio y al cerrar el reto. Respeta la cantidad (bloquea la fila del premio para que dos registros simultáneos no
la rebasen; gana quien llega primero) y `eligible_member_ids` si se usa. Un premio ganado no se pierde aunque
después cambie el avance; el admin puede quitarlo (DELETE con RLS en `reward_assignments`).

Estados de `reward_assignments`: `earned` → `pending_delivery` → `delivered` (y de regreso si hubo un error).

| Función | Quién | Qué hace |
| --- | --- | --- |
| `save_reward(challenge, reward?, name, …, condition, params)` | Admin | Crea o edita el premio y su condición; valida parámetros y que la cantidad no baje de los ganadores actuales; entrega los que ya se cumplen |
| `assign_reward_manually(reward, member, note?)` | Admin | Da el premio a alguien (sirve para cualquier condición) |
| `set_reward_assignment_status(assignment, status)` | Admin | Cambia el estado de entrega y avisa al ganador |
| `list_challenge_rewards(challenge)` | Miembros y admins | Premios, condición, ganadores, mi avance (`me`) y, solo para admins, la lista de participantes |

Avisos nuevos en `notifications`: `reward_earned` (al ganador), `reward_member_earned` (a los admins),
`reward_status` (pendiente o entregado) y `challenge_started` (al iniciar el reto). La app los muestra en la pantalla
de avisos con un contador en vivo (Realtime sobre `notifications`, filtrado por usuario) y `reward_earned` además
como celebración.

## Superadministrador e insignias avanzadas (fase 9)

- **Quién es superadmin:** `profiles.is_superadmin`. Solo otro superadmin lo cambia (`admin_set_superadmin`) o una
  conexión directa a la base, como el SQL Editor de Supabase: así se nombra al primero (ver DEPLOYMENT.md).
- **Nunca ve datos de salud.** Las funciones `admin_*` devuelven cuentas, retos y conteos; ninguna trae pesos,
  medidas, fotos ni hábitos, y `can_view_member_health` no tiene excepción para el superadmin.

| Función | Qué hace |
| --- | --- |
| `admin_stats()` | Conteos: usuarios, altas en 7 y 30 días, entradas en 7 días, retos por estado, participaciones, registros en 7 días |
| `admin_list_users(buscar, límite, desde)` | Nombre, correo, alta, última entrada, retos activos, rol y suspensión |
| `admin_set_superadmin(usuario, sí/no)` | Da o quita el rol; siempre queda al menos uno |
| `admin_set_suspended(usuario, sí/no, motivo)` | Suspende (`banned_until` en Auth y cierra sus sesiones) o reactiva. No a sí mismo ni a otro superadmin |
| `admin_list_challenges(buscar, estado, límite, desde)` | Retos con fechas, participantes y quién lo creó |
| `admin_cancel_challenge(reto, motivo)` | Cancela un reto pendiente o activo y avisa a sus participantes (`challenge_cancelled`) |
| `admin_update_settings(...)` | Aviso general (es/en, `info` o `warning`) y `allow_challenge_creation` |
| `admin_recent_actions(límite)` | Bitácora: cada acción anterior queda en `audit_logs` con `new_data.adminAction` |

`app_settings` es una sola fila que todos con sesión leen. Si `allow_challenge_creation` es falso, un trigger impide
crear retos a quien no sea superadmin.

**Insignias nuevas** (se dan en `recalculate_member_scoring` y al cerrar el reto):

| Código | Cuándo |
| --- | --- |
| `early_bird` | Registraste peso el día en que empezó el reto |
| `streak_7` | 7 días seguidos registrando peso (reto diario) |
| `habit_streak_7`, `habit_streak_30` | 7 o 30 días seguidos con al menos un hábito del reto |
| `comeback` | Volviste a registrar después de 8 días sin registro (21 en reto semanal) |
| `points_500`, `points_1000` | Puntos acumulados en un reto |
| `podium` | Al cerrar: lugares 1 a 3 con avance o puntos |
| `veteran` | Al cerrar tu tercer reto terminado. Es general: `challenge_id` vacío |

`get_my_badge_progress()` devuelve lo mejor de todos tus retos (racha de peso, racha de hábitos, puntos y retos
terminados) para mostrar cuánto falta.

## Premios por semana o por mes (fase 9)

- `rewards.recurrence`: `none` (una vez), `weekly` (lunes a domingo) o `monthly` (mes calendario), en la zona del reto.
- Condiciones posibles en un premio periódico: `rank_position` (lugar por puntos del periodo), `points_total`
  (puntos del periodo) y `habits_count` (hábitos del reto cumplidos en el periodo). La cantidad es por periodo.
- `evaluate_periodic_rewards(reto)` cierra cada periodo **un día después** de su último día (para quien registra
  tarde) y lo marca en `reward_period_evaluations` para darlo una sola vez. La llama `refresh_challenge_statuses`
  (pg_cron cada 30 min y al abrir la app). Empate en lugar: quien sumó primero.
- `reward_assignments.period_start` guarda el periodo ganado; la unicidad es por premio, persona y periodo.
- Los premios periódicos no se asignan a mano. `list_challenge_rewards` devuelve `recurrence`, `periodStart` de cada
  ganador y `me.week` / `me.month` (puntos, hábitos y lugar del periodo en curso).

## Fotos, registro sin conexión, meta grupal e invitaciones (fase 8)

- **Fotos de progreso** (`progress_photos`): la imagen va en el bucket privado `progress-photos/<user_id>/<id>.jpg`
  y la fila guarda la ruta, el día y una nota. RLS: solo el dueño la ve, aunque comparta su peso con el admin.
  Un trigger valida que la ruta sea del dueño y limita a 200 fotos por reto. La app las muestra con URL firmadas de 1 hora.
- **Registro sin conexión**: `weight_records.client_id` (único) lo genera el teléfono. Si un registro hecho sin red
  se reenvía, el servidor responde «duplicado» y la app lo da por guardado. Las validaciones de siempre aplican al enviar.
- **Meta grupal**: premio `group_goal` con `percent` (1–100). Se cumple cuando el promedio de avance de los
  participantes con objetivo (`challenge_group_progress`) llega a ese porcentaje, y lo gana cada quien con objetivo
  (respeta la cantidad). Al registrar peso, si el reto tiene meta grupal, se revisan los premios de todo el grupo.
  `list_challenge_rewards` devuelve `groupProgress`.
- **Invitaciones por correo** (`challenge_invitations.kind = 'email'`): `create_email_invitation(challenge, email)`
  (admin) crea o renueva un código de un solo uso que vence en 14 días; quien entra con él no necesita aprobación.
  `revoke_invitation(id)` la desactiva. `preview_challenge_by_code` y `join_challenge` aceptan ambos tipos.

## Hábitos, agua y actividad (fase 7)

- **Hábitos del reto** (`habits.challenge_id`): los crea el admin; cada uno cumplido da `points_config.habitCompleted`
  puntos (5 por defecto) una vez por hábito y día, dentro del reto y desde tu ingreso.
- **Hábitos personales** (`habits.member_id`): solo los ves tú y no dan puntos ni cuentan para premios.
- **Racha**: días seguidos con al menos un hábito del reto cumplido. La actual sigue viva si cumpliste hoy o ayer.
- **Agua y actividad** (`daily_activity`): agua en ml, pasos y minutos activos, una fila por persona y día. Privada
  (RLS: solo el dueño) y no cuenta para la clasificación.
- Desde esta fase `habits`, `habit_records` y `daily_activity` solo se escriben con funciones.

| Función | Quién | Qué hace |
| --- | --- | --- |
| `save_habit(challenge, habit?, name, description, icon, personal, active)` | Admin (del reto) o participante (personal) | Crea, edita, pausa o reactiva; máximo 12 activos |
| `set_habit_done(habit, day, done)` | Dueño | Marca o desmarca hoy o los 2 días anteriores, con el reto activo; recalcula puntos y premios |
| `log_daily_activity(day, water_ml, steps, active_minutes)` | Cualquier usuario | Guarda o corrige el día (hoy o hasta 2 días antes) |
| `get_my_habits(challenge, day?)` | Participante | Hábitos con su estado del día, racha, total, últimos 14 días y actividad |

`member_habit_stats(member)` (interna) calcula hábitos cumplidos, mejor racha y racha actual. Las condiciones de
premio nuevas son `habits_count` (`count`, 1–10 000) y `streak` (`days`, 2–365); `list_challenge_rewards` devuelve
`habitsDone`, `bestStreak` y `currentStreak` en `me`. Las medidas corporales usan la tabla `body_measurements`
directamente (RLS de la fase 1: solo el dueño escribe; las ve quien puede ver su peso).

## Tu cuenta: exportar y eliminar (fase 6)

| Función | Quién | Qué hace |
| --- | --- | --- |
| `export_my_data()` | Cualquier usuario con sesión | Devuelve en JSON solo tus datos: cuenta, perfil, y por reto tu membresía, objetivo, pesos, medidas, hábitos, puntos y premios; además insignias y avisos. No incluye datos de otras personas |
| `prepare_account_deletion(user)` | Solo `service_role` (Edge Function) | En cada reto donde eres admin pasa la administración (y la propiedad) a otro participante activo, prefiriendo a otro admin y luego al más antiguo, y le avisa (`admin_handover`). Si no queda nadie, cancela el reto y desactiva sus invitaciones |

Eliminar la cuenta lo hace la Edge Function `delete-account` (`supabase/functions/delete-account`): valida la
sesión del usuario, exige `{"confirm":"DELETE"}`, llama a `prepare_account_deletion`, borra sus archivos en los
buckets `avatars` y `progress-photos` y elimina el usuario de Auth. Lo demás se borra en cascada (`profiles` →
membresías, registros, puntos, premios ganados, avisos). La llave secreta solo existe dentro de la función.

## Relaciones

Todo gira alrededor de `challenge_members`: la pertenencia de un usuario a un reto tiene el objetivo, los
registros, los puntos y las recompensas. Así una persona puede estar en varios retos con metas distintas.

```mermaid
erDiagram
  profiles ||--o{ challenges : "crea"
  profiles ||--o{ challenge_members : "participa"
  challenges ||--o{ challenge_members : "tiene"
  challenges ||--o{ challenge_invitations : "genera"
  challenges ||--o{ habits : "define"
  challenges ||--o{ rewards : "ofrece"
  challenge_members ||--o| participant_goals : "fija"
  challenge_members ||--o{ weight_records : "registra"
  challenge_members ||--o{ body_measurements : "mide"
  challenge_members ||--o{ habit_records : "cumple"
  habits ||--o{ habit_records : "se registra en"
  challenge_members ||--o{ points_transactions : "acumula"
  rewards ||--o{ reward_rules : "se gana con"
  rewards ||--o{ reward_assignments : "se asigna"
  challenge_members ||--o{ reward_assignments : "recibe"
  achievements ||--o{ user_achievements : "se desbloquea"
  profiles ||--o{ user_achievements : "obtiene"
  profiles ||--o{ notifications : "recibe"
  profiles ||--o{ audit_logs : "provoca"
```

## Tablas

| Tabla | Propósito | Quién lee | Quién escribe |
| --- | --- | --- | --- |
| `profiles` | Nombre, avatar, idioma, unidad, estatura, tema; rol de superadmin y suspensión | Solo el dueño (otros ven nombre y avatar vía `get_public_profiles()`) | Dueño (columnas permitidas); alta por trigger |
| `challenges` | Retos: fechas, zona horaria, cupo, frecuencia, criterio, puntos, reglas, estado | Miembros y dueño | Admin del reto (columnas de configuración). Estado y alta: funciones |
| `challenge_members` | Pertenencia, rol, estado, privacidad, puntos totales, posición final | El propio, miembros activos del reto, admin | Participante: solo `share_weight*`. Resto: funciones |
| `challenge_invitations` | Código general (8 caracteres sin O/0/I/1) e invitaciones por correo | Solo admin | Funciones |
| `participant_goals` | Peso inicial, objetivo, fechas; `locked_at` al iniciar el reto | Dueño; grupo si comparte; admin si autoriza | Dueño mientras no esté bloqueado |
| `weight_records` | Registros de peso con `local_day` y borrado lógico | Dueño; grupo si comparte; admin si autoriza | Dueño (inserta en retos activos; edita 48 h) |
| `body_measurements` | Medidas opcionales | Igual que peso | Dueño |
| `habits`, `habit_records` | Hábitos del reto o personales y su cumplimiento diario | Miembros / dueño | Admin (del reto) o dueño (personales) |
| `rewards`, `reward_rules` | Recompensas y condiciones del motor de reglas | Miembros | Admin del reto |
| `reward_assignments` | Recompensas ganadas y su entrega | Miembros del reto | Motor de reglas (funciones) |
| `achievements`, `user_achievements` | Catálogo de insignias y obtenidas | Todos / quien comparte reto | Funciones |
| `points_transactions` | Libro mayor de puntos | Dueño y admin | Funciones (nunca el cliente) |
| `notifications` | Avisos dentro de la app | Dueño | Funciones; el dueño marca `read_at` |
| `audit_logs` | Historial de cambios con valor anterior y nuevo; acciones del superadmin | Autor, afectado y admin si el afectado autorizó | Triggers y funciones `admin_*` |
| `app_settings` | Aviso general y si se pueden crear retos (una fila) | Todos con sesión | `admin_update_settings` |

### Restricciones clave

- `unique (challenge_id, user_id)` en `challenge_members`; un solo `participant_goals` por miembro.
- `target_weight_kg < start_weight_kg`, `end_date > start_date`, pesos entre 20 y 400 kg.
- Puntos: un solo `weight_log` y un solo `week_completed` por miembro y día (`points_once_per_day_idx`);
  un hábito por día; `milestone` y `goal_reached` una sola vez por miembro.
- Un solo código general activo por reto.
- La zona horaria se valida contra `pg_timezone_names`.
- Tras iniciar el reto no cambian `start_date`, `points_config`, `ranking_criterion`, `log_frequency`,
  `weigh_in_weekday` ni `timezone`. El estado solo lo cambian funciones del sistema.
- `weight_records`: solo en retos activos, no en el futuro, máximo 7 días atrás; edición y borrado lógico
  solo dentro de 48 h desde su captura.

## Privacidad del peso

`can_view_member_health(member_id)` decide quién ve peso, medidas y objetivo:

1. El dueño, siempre.
2. Miembros activos del mismo reto, solo si el participante activó `share_weight` y el reto tiene `allow_weight_sharing`.
3. El admin del reto, solo si el participante activó `share_weight_with_admin`.

El superadministrador **no** tiene una excepción: no ve datos de salud por serlo.

## Storage

| Bucket | Público | Ruta | Escribe |
| --- | --- | --- | --- |
| `avatars` | Sí | `<user_id>/archivo` | El dueño |
| `challenge-covers` | Sí | `<challenge_id>/archivo` | Admin del reto |
| `progress-photos` | **No** | `<user_id>/<id>.jpg` (con fila en `progress_photos`) | Solo el dueño (también es el único que lee) |

## Pruebas

`supabase/tests/08_photos_group_invites.test.sql` agrega 20 aserciones (invitaciones por correo: normalización, un solo uso, sin aprobación, revocación; meta grupal; `client_id` sin duplicados; fotos privadas aun con el peso compartido; exportación).

`supabase/tests/07_habits.test.sql` agrega 34 aserciones de hábitos (permisos, ventana de días, puntos solo por hábitos del reto, rachas, premios por hábitos y racha que no se pierden, hábitos pausados, privacidad de agua y actividad, exportación).

`supabase/tests/06_account.test.sql` agrega 19 aserciones de cuenta (la exportación solo trae tus datos, traspaso de admin y de propiedad, reto cancelado si queda vacío, borrado en cascada y clasificación después del borrado).

`supabase/tests/05_rewards.test.sql` agrega 39 aserciones de premios (permisos, validaciones, condición cumplida al registrar, cantidad limitada, no se pierde un premio, asignación manual, estados de entrega, avisos, primer lugar al cerrar, borrado del admin).

`supabase/tests/04_scoring.test.sql` agrega 30 aserciones de puntos (una vez por día, semana completa, hitos, borrar ajusta), insignias y avisos, privacidad de la clasificación, desempate y cierre congelado.

`supabase/tests/03_progress.test.sql` agrega 25 aserciones de objetivos y registros (validaciones, bloqueo al iniciar, desbloqueo por el admin, auditoría, ventana de 7 días y de 48 h, borrado lógico, privacidad frente al admin, quien se une tarde).

`supabase/tests/02_challenges.test.sql` agrega 43 aserciones de la API de retos (crear, códigos, unirse, cupo, mitad del reto, aprobación, roles, salir, cancelar, estados automáticos).

`supabase/tests/01_rls.test.sql` contiene 40 aserciones: privacidad del peso entre participantes, admin y
extraños; que nadie pueda insertarse puntos, recompensas, rol de admin o superadmin; ventana de 48 h; bloqueo
de objetivos; auditoría; restricciones de integridad; formato de códigos de invitación.

```bash
# Con un PostgreSQL 16+ local (usa stubs mínimos de auth/storage de Supabase):
PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres npm run test:db
```

Con la CLI de Supabase y Docker también puedes levantar todo el backend local: `npx supabase start`.

## Datos de prueba

Las pruebas SQL crean y borran sus propios usuarios y retos.

`supabase/seed.sql` carga datos de demostración **solo en local** (`npx supabase db reset`): cuatro usuarios
(`ana`, `beto`, `carla`, `dario` `@demo.local`, contraseña `Demo1234`) y el reto activo «Reto Primavera» con
código `GRUP2345`, objetivos, dos semanas de registros, tres premios de ejemplo y dos hábitos del reto. `supabase db push` no lo envía a producción.
