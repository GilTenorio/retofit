# Hoja de ruta

El MVP se entrega en 6 fases, cada una funcional y publicada en GitHub Pages. Las fases 7 a 9 completan la
especificación original.

| Fase | Entrega | Estado |
| --- | --- | --- |
| 1 | Arquitectura, proyecto Ionic/Angular, migraciones SQL con RLS, autenticación (correo, Google, recuperación), idioma es/en, tema claro/oscuro, PWA base, CI/CD a Pages, documentación | ✅ Lista |
| 2 | Crear retos, código y enlace de invitación, unirse, aprobar, participantes, administración básica, `seed.sql` de demostración | ✅ Lista |
| 3 | Objetivo personal con validaciones de salud, registro de peso, historial de cambios, gráficas (7/30/90 días, reto completo), dashboard real | ✅ Lista |
| 4 | Puntos, ranking con privacidad, Realtime, insignias básicas, celebraciones, cierre automático del reto | ✅ Lista |
| 5 | Motor de recompensas, editor para admins, estados de entrega, notificaciones en la app | ✅ Lista |
| 6 | Pulido visual, modo sin conexión de lectura, exportar y eliminar cuenta (Edge Functions), pruebas E2E en WebKit y Chromium | ✅ Lista |
| 7 | Hábitos, medidas corporales, agua y actividad | ✅ Lista |
| 8 | Fotos privadas, registros sin conexión con sincronización, objetivos grupales, invitaciones por correo, optimización del bundle (imports por componente de Ionic) | ✅ Lista |
| 9 | Panel de superadministrador, insignias avanzadas, compilación nativa con Capacitor | ✅ Lista |

## Pendientes conocidos

- **App nativa:** el proyecto de Android se genera en tu PC con `npm run cap:add:android` (la CLI de Capacitor 9
  pide Node 24). iOS necesita una Mac con Xcode. Google en la app nativa necesita enlaces profundos (deep links)
  y por ahora se oculta ahí; correo y contraseña funcionan igual.
- Suspender una cuenta bloquea el inicio de sesión al momento, pero una sesión abierta puede durar hasta 1 hora
  más (lo que dura su token).

- El bundle inicial pesa ~1.0 MB (~242 kB comprimido) desde que Ionic se importa por componente (fase 8;
  antes ~1.6 MB). Aviso del presupuesto en 1.1 MB, error en 1.5 MB. `npm run check:imports` lo vigila en CI.
- Chart.js (~180 kB) se carga solo en la pantalla «Mi progreso» (chunk diferido) y registra únicamente los
  módulos de la gráfica de línea.
- Todas las condiciones de premio del esquema ya funcionan (la meta grupal desde la fase 8).
- Agua y actividad son por persona y día (no por reto) y no cuentan para la clasificación. Las medidas corporales
  siguen siendo por reto, como el peso.
- Sin conexión se puede leer lo último que se vio y registrar peso (se envía solo al volver la red). Hábitos,
  agua, medidas y fotos todavía necesitan conexión. Si cierras sesión con registros pendientes, se pierden.
- Las invitaciones por correo abren la app de correo de quien invita (enlace `mailto:`); RetoFit no envía correos
  por su cuenta porque no hay un SMTP propio configurado.
- La prueba de accesibilidad (axe, WCAG 2.1 A/AA) solo falla por problemas graves o críticos; quedan avisos
  menores por revisar en el pulido de fases siguientes.
- Las versiones de las GitHub Actions deben revisarse con Dependabot (`.github/dependabot.yml`).
