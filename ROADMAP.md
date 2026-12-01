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
| 8 | Fotos privadas, registros sin conexión con sincronización, objetivos grupales, invitaciones por correo, optimización del bundle (imports por componente de Ionic) | Siguiente |
| 9 | Panel de superadministrador, insignias avanzadas, compilación nativa con Capacitor | Posterior |

## Pendientes conocidos

- El bundle inicial pesa ~1.5 MB (~280 kB comprimido; aviso del presupuesto subido a 1.6 MB en la fase 2) porque los componentes de Ionic se importan desde el paquete
  principal. Se puede reducir importando desde `@ionic/angular/<componente>` (fase 8).
- Chart.js (~180 kB) se carga solo en la pantalla «Mi progreso» (chunk diferido) y registra únicamente los
  módulos de la gráfica de línea.
- Los premios por meta grupal (`group_goal`) quedan para la fase 8; el esquema ya los admite, pero `save_reward`
  los rechaza por ahora. Los de hábitos (`habits_count`) y racha (`streak`) ya funcionan desde la fase 7.
- Agua y actividad son por persona y día (no por reto) y no cuentan para la clasificación. Las medidas corporales
  siguen siendo por reto, como el peso.
- El modo sin conexión es de solo lectura: muestra lo último que se vio con internet. Registrar sin conexión y
  sincronizar después queda para la fase 8.
- La prueba de accesibilidad (axe, WCAG 2.1 A/AA) solo falla por problemas graves o críticos; quedan avisos
  menores por revisar en el pulido de fases siguientes.
- Las versiones de las GitHub Actions deben revisarse con Dependabot (`.github/dependabot.yml`).
