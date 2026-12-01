# Guía para agentes y colaboradores

Reglas para cualquier persona o agente de IA que modifique RetoFit.

## Antes de cambiar algo

1. Lee `ARCHITECTURE.md` y `DATABASE.md`.
2. Respeta las decisiones registradas en `ARCHITECTURE.md › Decisiones`. Si un cambio las contradice, pide aprobación.
3. Trabaja por fases (`ROADMAP.md`) y actualiza `CHANGELOG.md` en cada entrega.

## Reglas de código

- Componentes standalone, `ChangeDetectionStrategy.OnPush`, signals. Nada de `NgModule`.
- Los componentes no importan `@supabase/supabase-js`: usa repositorios en `src/app/data`.
- La lógica de negocio pura va en `src/app/domain` y lleva pruebas (`*.spec.ts`, Vitest).
- Pesos siempre en kg en datos y API; conversión solo al mostrar. Fechas en UTC; días en la zona del reto.
- Todo texto visible va en `src/app/core/i18n/translations.es-MX.ts` **y** `translations.en.ts`.
- Accesibilidad: etiquetas en campos, `aria-hidden` en iconos decorativos, foco visible, contraste AA.
- No agregues dependencias sin justificarlo en el PR.
- Ionic se importa **por componente**: `import { IonButton } from '@ionic/angular/ion-button'`,
  `import { AlertController } from '@ionic/angular/alert-controller'`. Solo los tipos (`import type { ViewWillEnter }`)
  vienen de `@ionic/angular`. `npm run check:imports` falla si no; importar el paquete completo suma ~600 kB al inicio.

## Reglas de base de datos y seguridad

- Nunca edites una migración aplicada: crea `supabase/migrations/<timestamp>_<nombre>.sql`.
- Toda tabla nueva: RLS activado y forzado, `revoke all ... from anon, authenticated`, permisos por columna.
- Puntos, ranking, recompensas, membresías y estados de reto solo se escriben desde funciones `security definer`
  con `set search_path = ''` y objetos calificados (`public.tabla`).
- Agrega aserciones a `supabase/tests/*.test.sql` para cada política nueva y corre `npm run test:db`.
- Usa las skills de Supabase en `.claude/skills/` (`supabase`, `supabase-postgres-best-practices`). Crea migraciones
  con `npx supabase migration new <nombre>` y corre `npx supabase db advisors` antes de entregar.
- Los errores de funciones SQL se traducen en `core/errors/error-message.ts`: si agregas un `raise exception`,
  agrega su fragmento y las traducciones.
- Nunca pongas la clave `service_role` ni secretos en el frontend, en `.env` versionado o en el repositorio.
- No implementes pagos ni transferencias: las recompensas monetarias son solo informativas.
- No recomiendes dietas ni establezcas objetivos extremos; usa las advertencias de `domain/rules/goals.ts`.

## Antes de entregar

```bash
npm test
npm run test:db          # requiere PostgreSQL local
npm run build:pages && npm run check:secrets
```

### Pruebas E2E (Playwright, Chromium y WebKit)

```bash
npx supabase start && npx supabase db reset          # stack local con el seed (ana/beto/carla/dario@demo.local, Demo1234)
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SERVICE_ROLE_KEY)=')"
SUPABASE_URL=$API_URL SUPABASE_ANON_KEY=$PUBLISHABLE_KEY BASE_HREF=/retofit/ npm run build:pages
E2E_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY npm run e2e    # --project chromium para correr solo uno
```

- La llave de servicio es la de demostración del stack local; nunca la de producción.
- Ionic deja páginas ocultas en el DOM: usa el helper `visible()` de `e2e/helpers.ts`.
- `e2e/a11y.spec.ts` revisa con axe las pantallas principales; los íconos decorativos llevan `aria-hidden="true"`
  y las barras de avance un `aria-label`.
- En CI el job «Pruebas E2E» corre en cada push y bloquea la publicación si falla (sube el reporte como artefacto).

- Desde la fase 4, Gil pidió publicar cada fase directo en `main` (sin pull request), después de pasar pruebas,
  `npx supabase db advisors` y la prueba E2E. Aplica la migración nueva a Supabase antes de subir a `main`.
