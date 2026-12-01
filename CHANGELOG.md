# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico.

## [0.9.0] - 2026-12-01

### Agregado

- **Panel de superadministrador** (`/#/admin`, desde Perfil cuando tienes el rol):
  - Resumen con conteos: usuarios, altas, quién entró en 7 días, retos por estado, participaciones y registros.
  - Usuarios: buscar por nombre o correo, dar o quitar el rol de superadmin, suspender o reactivar una cuenta
    (suspender bloquea el inicio de sesión y cierra sus sesiones; no borra datos).
  - Retos: buscar, filtrar por estado y cancelar uno que no cumpla las reglas (se avisa a sus participantes).
  - General: aviso para todos en el inicio (español e inglés, informativo o importante) y pausar la creación de retos.
  - Bitácora de acciones del superadmin.
  - Por diseño no ve pesos, medidas, fotos ni hábitos de nadie: solo cuentas y conteos.
- **9 insignias nuevas:** Desde el día uno, Racha de 7 días, Hábito de una semana, Hábito de un mes, De regreso,
  500 y 1000 puntos, Podio (lugares 1 a 3) y Veterano (3 retos terminados, insignia general).
- En Perfil, las insignias bloqueadas que dependen de un número muestran cuánto falta (por ejemplo, 12 de 30 días),
  y al tocar una insignia se ve qué pide.
- **App nativa con Capacitor 9:** `npm run build:native` y `npm run cap:android` para compilar la app de Android en tu PC.
  En la app nativa no hay service worker, los enlaces de invitación apuntan a la PWA pública y el botón de Google se oculta.
- **Premios por intervalo:** un premio se puede ganar **cada semana** (lunes a domingo) o **cada mes**, por lugar en
  puntos del periodo, puntos o hábitos del periodo. La cantidad es por periodo y se entrega sola al día siguiente de
  cerrar el periodo (martes o día 2). En Premios se ve tu avance de la semana o el mes y quién ganó cada periodo.
- `get_my_badge_progress`, funciones `admin_*`, tabla `app_settings`, premios por periodo y 51 pruebas SQL nuevas.

### Cambiado

- **Nuevo estilo «Inferno»:** negro, rojo fuego y naranja. El modo oscuro es el look principal; el claro usa
  fondo crema con rojo fuego más oscuro para mantener buen contraste. Iconos de la app nuevos.
- El primer superadministrador se nombra desde el SQL Editor de Supabase (ver DEPLOYMENT.md).

## [0.8.0] - 2026-12-01

### Agregado

- **Fotos de progreso privadas:** sube fotos desde Mi progreso, compara la primera con la más reciente y bórralas
  cuando quieras. Nadie más las ve, ni el admin del reto.
- **Registrar peso sin conexión:** si no hay red, el registro se guarda en el teléfono, se muestra como
  «pendiente de enviar» y se envía solo al volver la conexión, sin duplicarse.
- **Meta grupal:** premio que gana todo el grupo cuando el promedio de avance llega a un porcentaje.
- **Invitaciones por correo:** el admin escribe un correo y se abre su app de correo con el mensaje y un enlace de
  un solo uso (vence en 14 días, entra sin aprobación). Puede ver si se aceptó y revocarla.
- Accesos rápidos a Mis hábitos, Medidas y Fotos desde Mi progreso.
- `progress_photos`, `weight_records.client_id`, `create_email_invitation`, `revoke_invitation`, `challenge_group_progress`
  y 20 pruebas SQL nuevas; pruebas E2E de fotos, registro sin conexión e invitaciones.

### Cambiado

- La app inicial pesa 1.0 MB en vez de 1.6 MB (242 kB comprimido en vez de ~280 kB): Ionic se importa por componente.
  `npm run check:imports` lo vigila en CI.
- La descarga de datos incluye la lista de fotos (formato versión 3).

## [0.7.0] - 2026-12-01

### Agregado

- **Mis hábitos:** pantalla por reto para marcar los hábitos de hoy o de los 2 días anteriores, con racha actual,
  mejor racha, total de hábitos cumplidos y los últimos 14 días. Acceso desde Inicio y desde el detalle del reto.
- **Hábitos del reto:** el admin los agrega, edita y pausa. Cada hábito cumplido da 5 puntos (configurable en el reto),
  una vez por hábito y día.
- **Hábitos personales:** cada quien agrega los suyos; solo los ve esa persona y no dan puntos.
- **Agua y actividad:** vasos de agua, pasos y minutos activos por día. Privado y fuera de la clasificación.
- **Medidas corporales:** cintura, cadera, pecho, brazo y muslo, con el cambio desde tu primera medición.
- **Premios nuevos:** por hábitos cumplidos y por racha de días seguidos.
- La descarga de datos incluye hábitos personales y actividad diaria (formato versión 2).
- `save_habit`, `set_habit_done`, `log_daily_activity`, `get_my_habits`, tabla `daily_activity` y 34 pruebas SQL nuevas.
- Pruebas E2E de hábitos, agua, medidas y hábitos del admin; la revisión de accesibilidad incluye las pantallas nuevas.

## [0.6.0] - 2026-12-01

### Agregado

- **Lectura sin conexión:** sin internet se siguen viendo tus retos, tu progreso, la clasificación, los premios y los
  avisos tal como los viste la última vez.
- **Descargar mis datos** (Ajustes › Tu cuenta): un archivo JSON con tu cuenta, perfil, retos, pesos, objetivos,
  puntos, premios, insignias y avisos. Solo trae tus datos.
- **Eliminar mi cuenta:** pide escribir ELIMINAR para confirmar. Si eras admin de un reto, la administración pasa a
  otro participante (y recibe un aviso); si el reto se queda sin nadie, se cancela. Se borran también tus fotos.
- Edge Function `delete-account`, funciones `export_my_data` y `prepare_account_deletion` y 19 pruebas SQL nuevas.
- Pruebas E2E con Playwright en Chromium y WebKit (entrar, crear reto, registrar peso, clasificación, premios,
  idioma, exportar y eliminar cuenta, sin conexión y accesibilidad con axe), también en CI antes de publicar.

### Cambiado

- Verde principal más oscuro (#047857) y texto dorado más legible para cumplir el contraste WCAG AA.
- Íconos decorativos ocultos para lectores de pantalla y barras de avance con nombre accesible.

### Corregido

- El detalle de un reto podía quedar vacío al abrirlo directo, porque dos cargas de la lista competían.

## [0.5.0] - 2026-12-01

### Agregado

- Pantalla de premios: cada premio muestra cómo se gana, cuántos quedan, la fecha de entrega, los ganadores y
  cuánto te falta (barra de avance). Los premios se ganan solos al cumplir la condición: lugar final, objetivo
  cumplido, % de avance o puntos.
- Editor de premios para el admin (nombre, tipo, icono, valor informativo, cantidad, fecha de entrega y condición),
  asignación manual a un participante y estados de entrega (ganado, pendiente de entrega, entregado).
- Avisos dentro de la app con campana y contador en vivo: premios ganados y entregados, inicio y fin del reto,
  insignias, solicitudes y nuevos participantes. Al tocar un aviso se abre la pantalla que corresponde.
- Celebración a pantalla completa al ganar un premio.
- «Tu próximo premio» en Inicio y acceso a los premios desde el detalle del reto.
- `save_reward`, `assign_reward_manually`, `set_reward_assignment_status`, `list_challenge_rewards` y 39 pruebas SQL nuevas.

### Corregido

- Borrar un reto que tenía premios ya no falla por la bitácora de auditoría.

## [0.4.0] - 2026-12-01

### Agregado

- Puntos automáticos al registrar peso: registro diario (o semanal), semana completa, mitad del objetivo y objetivo
  alcanzado. Registrar dos veces el mismo día no suma, y corregir o borrar un registro ajusta los puntos.
- Clasificación por reto con podio, tu lugar, % de avance, puntos y constancia. Se actualiza en vivo en los demás
  teléfonos (Realtime) y nunca muestra kilos de quien no los compartió.
- Insignias: primer paso, semana completa, racha de 30 días, mitad del camino, objetivo cumplido, campeón del reto
  y constante. Se ven en el Perfil y en «Mi progreso».
- Celebraciones a pantalla completa con confeti al ganar una insignia y al terminar un reto (con tu lugar final).
- Cierre automático: al pasar la fecha de fin, la clasificación queda congelada y se avisa a cada participante.
- «Mi progreso» muestra tus puntos, cómo los ganaste y tus insignias del reto.
- `get_leaderboard` y 30 pruebas SQL nuevas.

## [0.3.0] - 2026-12-01

### Agregado

- Mi objetivo por reto: peso inicial y objetivo en kg o lb, resumen de cuánto bajar por semana, advertencias de salud
  (más de 1 kg por semana o IMC menor a 18.5) sin bloquear, y aviso de que RetoFit no da consejos médicos.
  Se puede cambiar hasta que empieza el reto; después queda bloqueado y solo el admin lo desbloquea para una corrección.
- Registrar peso: elegir reto activo, peso precargado con el último registro, fecha y hora de los últimos 7 días,
  nota opcional y confirmación si cambia 2 kg o más respecto al último registro.
- Mi progreso: anillo de avance, peso actual, cambio, lo que falta y tendencia semanal; gráfica de línea con la meta
  (7, 30, 90 días o todo el reto); historial con corrección y borrado durante 48 h; privacidad de mis kilos.
- Inicio muestra tu avance en cada reto activo con acceso directo a registrar peso.
- En el detalle del reto: accesos a «Mi progreso» y «Registrar peso», y la acción de admin «Desbloquear objetivo».
- Funciones `set_my_goal`, `unlock_goal` y `get_my_progress` con 25 pruebas SQL nuevas.

### Cambiado

- El objetivo ya no se escribe directo en `participant_goals`; todo pasa por `set_my_goal`.
- Los menús de acciones esperan a cerrarse antes de abrir el siguiente diálogo (antes la página podía quedar oculta
  para lectores de pantalla).

## [0.2.0] - 2026-11-30

### Agregado

- Retos: crear y editar (fechas, zona horaria, cupo, aprobación, peso compartido, reglas, criterio para ganar,
  frecuencia diaria o semanal, modalidades, puntos por acción y portada redimensionada en el navegador).
- Invitaciones por código de 8 caracteres o enlace `#/join/CODIGO`, con vista previa antes de unirse, compartir con
  el menú del sistema y copiar al portapapeles. El admin puede generar un código nuevo.
- Entrada automática por defecto o con aprobación; el admin aprueba, rechaza, retira y nombra administradores.
  Salir del reto y cancelarlo.
- «Mis retos» con pestañas En curso / Terminados, cuenta regresiva, avance del tiempo, actualización al deslizar
  y caché local para verlos sin conexión. Inicio muestra tus retos activos.
- API de retos en PostgreSQL (funciones `security definer`) con estados automáticos por pg_cron y 43 pruebas SQL.
- `seed.sql` con usuarios y un reto de demostración para desarrollo local.
- Skills de Supabase para agentes (`.claude/skills`).

### Cambiado

- `public_profiles` pasa de vista a la función `get_public_profiles()` y se corrigieron los avisos de
  `supabase db advisors` (search_path, RLS con `(select auth.uid())`, índices de llaves foráneas).
- Errores de la base de datos traducidos a mensajes claros en español e inglés.

## [0.1.0] - 2026-11-30

### Agregado

- Proyecto Angular 22 + Ionic 9 con componentes standalone, signals, detección de cambios sin zone.js y TypeScript estricto.
- Capa de dominio con cálculo de progreso (fórmula acordada, tope de 100 %, sin división entre cero), tendencia,
  validación de objetivos con advertencias de salud, conversión kg/lb y fechas por zona horaria.
- Esquema PostgreSQL de 17 tablas con claves, índices, restricciones y auditoría.
- Row Level Security en todas las tablas, privilegios por columna, vista `public_profiles`, políticas de Storage
  y publicación Realtime.
- 40 pruebas SQL de seguridad y 27 pruebas unitarias.
- Autenticación con correo (verificación y recuperación de contraseña) y Google opcional, flujo PKCE.
- Barra inferior con Inicio, Retos, Clasificación, Premios y Perfil, y botón destacado para registrar avance.
- Perfil editable, configuración de idioma (español/inglés), tema (automático/claro/oscuro) y unidad (kg/lb).
- PWA: manifiesto, iconos 192/512 y maskable, Apple Touch Icon, service worker, aviso de nueva versión, aviso sin
  conexión, instrucciones de instalación por plataforma y detección de app instalada.
- Despliegue automático a GitHub Pages con pruebas de app y base de datos, y revisión de secretos en el build.
