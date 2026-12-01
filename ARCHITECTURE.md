# Arquitectura

RetoFit es un cliente estático (Ionic + Angular) servido por GitHub Pages que habla directo con Supabase.
**Toda regla que afecte puntos, ranking o recompensas se ejecuta en PostgreSQL, nunca en el navegador.**

```
iPhone / Android / PC ──► GitHub Pages (HTTPS, /retofit/)
                              │  PWA Ionic + Angular
                              │  ├─ features/*   pantallas + stores (signals)
                              │  ├─ data/        repositorios (único lugar que usa supabase-js)
                              │  ├─ domain/      reglas puras (progreso, objetivos, unidades, fechas)
                              │  ├─ core/        sesión, guards, i18n, tema, PWA, IndexedDB
                              │  └─ shared/      componentes, utilidades
                              ▼
                     Supabase (clave pública + JWT del usuario)
                     ├─ Auth: correo con verificación, recuperación, Google
                     ├─ PostgreSQL: 17 tablas, RLS en todas, funciones y triggers
                     ├─ Realtime: ranking en vivo
                     ├─ Storage: avatares, portadas, fotos privadas
                     └─ Edge Functions: exportar y eliminar cuenta (fase 6)
```

## Capas del cliente

| Carpeta | Responsabilidad | Puede importar |
| --- | --- | --- |
| `src/app/domain` | Entidades y reglas de negocio puras. Sin Angular ni Supabase. Es lo más probado. | nada |
| `src/app/data` | Repositorios y mapeos fila ↔ entidad (`snake_case` ↔ `camelCase`). | `domain`, `core/supabase` |
| `src/app/core` | Cliente Supabase, `AuthService`, guards, i18n, tema, PWA, IndexedDB, mensajes de error. | `domain`, `data` |
| `src/app/shared` | Componentes reutilizables (`rf-empty-state`, `rf-progress-ring`), utilidades, validadores. | `domain` |
| `src/app/features/*` | Una carpeta por área, rutas con carga diferida. Los componentes solo muestran estado y emiten acciones. | todo lo anterior |

Reglas:

1. Los componentes **nunca** importan `@supabase/supabase-js`; usan repositorios o servicios.
2. Todo peso viaja y se guarda en **kg**; la UI convierte a lb solo para mostrar (`domain/rules/units.ts`).
3. Todas las fechas se guardan en **UTC**. "Hoy", semanas (lunes a domingo) y rachas se calculan en la **zona horaria del reto**.
4. Los textos visibles viven en `core/i18n/translations.*.ts`. El tipo de `EN` obliga a tener las mismas claves que `ES_MX`.
5. Componentes standalone con `ChangeDetectionStrategy.OnPush` y signals; la app es *zoneless*.

## Seguridad

- El navegador solo conoce la **clave pública** (`anon` / `publishable`). `scripts/generate-env.mjs` se niega a
  compilar si recibe una clave `service_role` o `sb_secret_`, y `npm run check:secrets` revisa el build.
- **RLS** en las 17 tablas; `anon` no tiene permisos. `authenticated` solo puede escribir columnas concedidas
  explícitamente (por ejemplo, un participante solo puede cambiar `share_weight` en su membresía).
- Las escrituras sensibles (crear reto, unirse, puntos, recompensas, cierre del reto) se hacen con funciones
  `security definer` con `search_path` vacío.
- Las redirecciones tras iniciar sesión solo aceptan rutas internas (`safeReturnUrl`).
- Al cerrar sesión se borra IndexedDB. El service worker **no** cachea respuestas de Supabase (`dataGroups: []`).

## Autenticación

- Flujo **PKCE** de Supabase. Los enlaces de confirmación, recuperación y Google regresan a la raíz de la app
  (`document.baseURI`, por ejemplo `https://usuario.github.io/retofit/`) con `?code=...`; supabase-js lo
  intercambia por la sesión al cargar.
- El evento `PASSWORD_RECOVERY` lleva a `/#/auth/reset-password`.
- `authGuard` guarda la ruta destino (`returnUrl`), útil para enlaces de invitación.

## PWA y GitHub Pages

- **Rutas con hash** (`/#/tabs/home`): recargar cualquier pantalla no da 404 en Pages. Además se publica `404.html`.
- `--base-href /<repo>/` en la compilación; el manifiesto usa rutas relativas (`start_url: "./"`, `scope: "./"`).
- Service worker de Angular: precarga la app, carga diferida de imágenes, navegación `freshness`.
- **Lectura sin conexión:** los repositorios leen con `LocalDbService.fresh(clave, consulta)`: van a la red y guardan
  la respuesta en IndexedDB; si la red falla, devuelven la última copia. Así se ven sin internet tus retos, progreso,
  clasificación, premios, avisos, hábitos y medidas de lo último que abriste.
- **Registro de peso sin conexión** (fase 8): `OfflineWeightsService` guarda el registro en la cola `pending` de
  IndexedDB con un `client_id` y lo envía al abrir la app o al volver la red; el servidor no duplica un `client_id`.
- `PwaService` detecta versión nueva (`VERSION_READY`) y muestra el aviso "Actualizar"; detecta si la app ya está
  instalada (`display-mode: standalone` o `navigator.standalone` en iOS) y ofrece `beforeinstallprompt` cuando existe.
  La pantalla `/#/settings/install` da instrucciones para iPhone, iPad, Android, Windows y macOS.

## App nativa (Capacitor)

- Mismo código que la PWA. `isNativeApp()` (en `core/config/app-config.ts`) apaga lo que no aplica dentro de la app:
  el service worker (los archivos ya vienen en el paquete) y el botón de Google (necesita deep links).
- `appRootUrl()` devuelve `PUBLIC_APP_URL` en la app nativa, para que los enlaces de invitación y los correos de
  Supabase abran la PWA pública en vez de `https://localhost`.
- `@capacitor/app` permite que el botón Atrás de Android navegue dentro de la app.

## Superadministrador

- Ruta `/#/admin` con `superadminGuard`; la base vuelve a validar el rol en cada función `admin_*`.
- `AppSettingsService` lee `app_settings` (cada 5 min como máximo) y `rf-announcement` muestra el aviso general en Inicio.

## Decisiones (resumen)

| # | Decisión |
| --- | --- |
| 1 | MVP de punta a punta primero, con modelo de datos y RLS completos desde el inicio. |
| 2 | Lógica protegida en PostgreSQL (funciones + triggers). Exportar tus datos es una función SQL (`export_my_data`); solo eliminar la cuenta usa una Edge Function, porque necesita la llave secreta para borrar el usuario de Auth. |
| 3 | Peso privado por defecto; compartir es opcional por reto; el admin no ve pesos sin autorización. |
| 4 | Objetivo por reto, bloqueado al iniciar el reto; registros editables 48 h con auditoría. |
| 5 | El admin elige un criterio principal (% de cumplimiento con tope 100 % o puntos). Ranking final congelado. |
| 6 | Entrada a retos con código de 8 caracteres o enlace; automática por defecto, aprobación opcional. |
| 7 | Correo + Google. Zona horaria por reto. Español e inglés desde el MVP. |

El documento de diseño completo (ER, navegación, criterios de aceptación) vive en el proyecto de Claude.
