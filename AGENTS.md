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

- Desde la fase 4, Gil pidió publicar cada fase directo en `main` (sin pull request), después de pasar pruebas,
  `npx supabase db advisors` y la prueba E2E. Aplica la migración nueva a Supabase antes de subir a `main`.
