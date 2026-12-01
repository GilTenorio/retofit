# Despliegue desde cero

Guía para publicar RetoFit en `https://<tu-usuario>.github.io/retofit/` con un proyecto propio de Supabase.
Tiempo estimado: 30 a 45 minutos la primera vez. Todo cabe en los planes gratuitos.

> **Regla de oro:** la app solo usa la clave **pública** de Supabase (`anon` o `publishable`). La clave
> `service_role` / `secret` nunca va en el código, en `.env` ni en variables de GitHub de este proyecto.

## 1. Crear el proyecto de Supabase

1. Entra a [supabase.com](https://supabase.com) y crea una organización si no tienes.
2. **New project**: nombre `retofit`, una contraseña de base de datos fuerte (guárdala en tu gestor de
   contraseñas) y la región más cercana a tu grupo (por ejemplo, *East US* o *West US* para México).
3. Cuando termine de crearse, ve a **Project Settings › API Keys** y copia:
   - **Project URL** (por ejemplo `https://abcdefghijkl.supabase.co`).
   - **Publishable key** (`sb_publishable_...`) o, si tu proyecto usa las claves anteriores, la **anon public**.

## 2. Aplicar las migraciones

### Opción A: con la CLI (recomendada)

```bash
npx supabase login
npx supabase link --project-ref <tu-project-ref>   # el ref es la parte antes de .supabase.co
npx supabase db push                               # aplica supabase/migrations en orden
```

### Opción B: desde el navegador

En **SQL Editor**, abre y ejecuta, **en este orden**, el contenido de cada archivo de `supabase/migrations/`:

1. `20261201000100_schema.sql`
2. `20261201000200_functions.sql`
3. `20261201000300_security.sql`
4. `20261201000400_challenges_api.sql`
5. `20261201024603_advisor_fixes.sql`
6. `20261201032222_progress_api.sql`
7. `20261201035441_scoring_leaderboard.sql`
8. `20261201042319_rewards_engine.sql`
9. `20261201045335_account_data.sql`
10. `20261201055000_habits_activity.sql`
11. `20261201060000_photos_offline_group.sql`

Verifica en **Table Editor** que aparezcan las 17 tablas con el candado de RLS activado.

### Edge Function para eliminar la cuenta

La opción «Eliminar mi cuenta» usa la función `delete-account`. Publícala una vez (y cada vez que cambie):

```bash
npx supabase functions deploy delete-account --no-verify-jwt --project-ref <tu-project-ref>
```

`--no-verify-jwt` es intencional: la función valida la sesión ella misma con `/auth/v1/user`. Usa las variables
`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` que Supabase ya inyecta; **no** las agregues al repositorio ni a GitHub.

## 3. Configurar la autenticación

En **Authentication**:

1. **Sign In / Providers › Email**: deja activado *Confirm email*.
2. **Policies / Passwords** (según la versión del panel puede estar en *Providers › Email*): longitud mínima
   **8** y requisito **letras y números**, igual que en la app.
3. **URL Configuration**:
   - **Site URL**: `https://<tu-usuario>.github.io/retofit/`
   - **Redirect URLs**: agrega
     - `https://<tu-usuario>.github.io/retofit/`
     - `http://localhost:4200/` (desarrollo)
4. **Emails / SMTP**: el correo incluido en Supabase está limitado a unos pocos envíos por hora y es solo para
   pruebas. Para usarla con tu grupo configura un SMTP propio (por ejemplo Resend, Brevo o tu proveedor de correo).
5. Opcional: en **Email Templates** traduce los asuntos y textos al español.

## 4. Inicio de sesión con Google (opcional)

1. En [Google Cloud Console](https://console.cloud.google.com/) crea un proyecto (o usa uno existente).
2. **APIs & Services › OAuth consent screen**: tipo *External*, nombre `RetoFit`, tu correo de soporte.
   Agrega el dominio `github.io` y los alcances `email`, `profile`, `openid`.
3. **APIs & Services › Credentials › Create credentials › OAuth client ID**:
   - Tipo: *Web application*.
   - **Authorized JavaScript origins**: `https://<tu-usuario>.github.io`
   - **Authorized redirect URIs**: `https://<tu-project-ref>.supabase.co/auth/v1/callback`
4. Copia el *Client ID* y el *Client secret*.
5. En Supabase: **Authentication › Sign In / Providers › Google**, actívalo y pega ambos valores.
   El *Client secret* se queda en Supabase; nunca en el repositorio.
6. En GitHub pondrás `GOOGLE_AUTH_ENABLED=true` (paso 6) para mostrar el botón.

## 5. Crear el repositorio en GitHub

```bash
cd C:\Proyectos\Personal\RetoFit
git remote add origin https://github.com/<tu-usuario>/retofit.git
git push -u origin main
```

(Crea antes el repositorio vacío `retofit` en GitHub, sin README.) Si el repositorio tiene otro nombre, la app
se publica en `/<nombre>/` automáticamente; actualiza las URLs de los pasos 3 y 4.

## 6. Configurar GitHub Pages y las variables públicas

1. **Settings › Pages › Build and deployment › Source**: *GitHub Actions*.
2. **Settings › Secrets and variables › Actions › pestaña Variables › New repository variable**:

   | Nombre | Valor |
   | --- | --- |
   | `SUPABASE_URL` | La Project URL del paso 1 |
   | `SUPABASE_ANON_KEY` | La clave publishable/anon del paso 1 |
   | `GOOGLE_AUTH_ENABLED` | `true` o `false` |

   Son **variables**, no secretos, porque terminan en el navegador de todas formas. La compilación se detiene
   si por error pones una clave `service_role` o `sb_secret_`.
3. Ve a **Actions** y vuelve a ejecutar el flujo *CI y despliegue a GitHub Pages* (o haz un nuevo push a `main`).
4. Al terminar, la app queda en `https://<tu-usuario>.github.io/retofit/`. GitHub Pages sirve HTTPS por defecto.

Cada push a `main` corre las pruebas unitarias, las pruebas de RLS contra PostgreSQL, compila, revisa secretos y publica.
Los pull requests corren pruebas y compilación, pero no publican.

## 7. Probar

1. Abre la URL en tu teléfono, crea una cuenta y confirma el correo **en el mismo dispositivo**.
2. Instala la app: Perfil › Configuración › Instalar la app muestra los pasos para tu plataforma.
3. Si algo falla al confirmar el correo o con Google, casi siempre es una URL que falta en
   *Authentication › URL Configuration › Redirect URLs*.

## 8. Nombrar al primer superadministrador

Crea tu cuenta en la app y luego, en Supabase › SQL Editor, corre (con tu correo):

```sql
update public.profiles set is_superadmin = true
 where id = (select id from auth.users where email = 'tu-correo@ejemplo.com');
```

Cierra y abre la app: en Perfil aparece **Superadministrador**. Desde ahí puedes nombrar a otros.

## 9. App nativa de Android (opcional)

Requisitos en tu PC: Node 24 LTS y Android Studio.

```bash
npm ci
# .env con SUPABASE_URL y SUPABASE_ANON_KEY (la clave pública, nunca la secreta)
npm run build:native        # compila con base href "/" y copia la app al proyecto nativo
npm run cap:add:android     # solo la primera vez: crea la carpeta android/
npm run build:native        # otra vez, para copiar la app a la carpeta nueva
npm run cap:android         # abre Android Studio: Run ▶ para probar o Build › Generate Signed Bundle para publicar
```

Después de cada cambio basta con `npm run build:native`. Notas:

- La app nativa usa el mismo Supabase. Los enlaces de invitación y los correos de Auth apuntan a la PWA pública
  (`PUBLIC_APP_URL`, por defecto `https://giltenorio.github.io/retofit/`).
- El botón de Google se oculta en la app nativa hasta configurar enlaces profundos (deep links).
- iOS: `npx cap add ios` en una Mac con Xcode.

## Desarrollo local

```bash
npm install
cp .env.example .env        # URL y clave pública de tu proyecto (o del Supabase local)
npm start                   # http://localhost:4200
```

Backend completo en tu máquina (requiere Docker):

```bash
npx supabase start          # aplica las migraciones; Mailpit en http://127.0.0.1:54324 recibe los correos
```

Usa la `PUBLISHABLE_KEY` que imprime el comando en tu `.env` y `SUPABASE_URL=http://127.0.0.1:54321`.

## Problemas comunes

| Síntoma | Causa probable |
| --- | --- |
| Pantalla "Falta configurar el servidor" | Faltan las variables `SUPABASE_URL` / `SUPABASE_ANON_KEY` en GitHub o en `.env` |
| 404 al abrir la URL | Pages no está en modo *GitHub Actions* o el flujo aún no termina |
| El enlace del correo abre pero no inicia sesión | La URL de la app no está en *Redirect URLs* |
| "redirect_uri_mismatch" con Google | El *Authorized redirect URI* no es exactamente `https://<ref>.supabase.co/auth/v1/callback` |
| No llegan correos | Límite del correo de prueba de Supabase: configura SMTP propio |
| La app no muestra la versión nueva | Cierra y vuelve a abrir la app; aparece el aviso "Actualizar" |
