# Hoja de ruta

El MVP se entrega en 6 fases, cada una funcional y publicada en GitHub Pages. Las fases 7 a 9 completan la
especificación original.

| Fase | Entrega | Estado |
| --- | --- | --- |
| 1 | Arquitectura, proyecto Ionic/Angular, migraciones SQL con RLS, autenticación (correo, Google, recuperación), idioma es/en, tema claro/oscuro, PWA base, CI/CD a Pages, documentación | ✅ Lista |
| 2 | Crear retos, código y enlace de invitación, unirse, aprobar, participantes, administración básica, `seed.sql` de demostración | Siguiente |
| 3 | Objetivo personal con validaciones de salud, registro de peso, historial de cambios, gráficas (7/30/90 días, reto completo), dashboard real | Pendiente |
| 4 | Puntos, ranking con privacidad, Realtime, insignias básicas, celebraciones, cierre automático del reto | Pendiente |
| 5 | Motor de recompensas, editor para admins, estados de entrega, notificaciones en la app | Pendiente |
| 6 | Pulido visual, modo sin conexión de lectura, exportar y eliminar cuenta (Edge Functions), pruebas E2E en WebKit y Chromium | Pendiente |
| 7 | Hábitos, medidas corporales, agua y actividad | Posterior |
| 8 | Fotos privadas, registros sin conexión con sincronización, objetivos grupales, invitaciones por correo, optimización del bundle (imports por componente de Ionic) | Posterior |
| 9 | Panel de superadministrador, insignias avanzadas, compilación nativa con Capacitor | Posterior |

## Pendientes conocidos

- El bundle inicial pesa ~1.3 MB (~260 kB comprimido) porque los componentes de Ionic se importan desde el paquete
  principal. Se puede reducir importando desde `@ionic/angular/<componente>` (fase 8).
- Las versiones de las GitHub Actions deben revisarse con Dependabot (`.github/dependabot.yml`).
