# RetoFit

Aplicación web progresiva (PWA) para organizar **retos grupales de pérdida de peso** con objetivos individuales,
registro de avances, clasificaciones justas y recompensas personalizables. Se instala desde el navegador en
iPhone, Android, Windows y macOS, sin tiendas de aplicaciones.

> Estado: **fase 9**: panel de superadministrador, 9 insignias nuevas con su avance, premios por semana o por mes, estilo «Inferno» y app nativa de Android con Capacitor. Antes: fotos privadas, peso sin conexión, meta grupal e invitaciones por correo (fase 8), hábitos y medidas (fase 7) y el MVP (fases 1 a 6). Las 9 fases del plan original están completas. Ver [ROADMAP.md](ROADMAP.md).

## Principios

- **Privacidad primero:** el peso es privado por defecto. El grupo ve el % de avance y los puntos; cada
  participante decide si comparte su peso. El superadministrador no ve datos de salud.
- **Competencia justa:** el ranking usa el % de cumplimiento del objetivo personal (con tope de 100 %) o puntos,
  nunca kilos perdidos. Puntos, ranking y recompensas se calculan en PostgreSQL; el cliente solo lee.
- **Salud:** no se recomiendan dietas. Los objetivos agresivos (más de ~1 kg/semana o IMC final < 18.5) muestran
  una advertencia y se sugiere orientación profesional.

## Stack

| Capa | Tecnología |
| --- | --- |
| Interfaz | Angular 22 (standalone, signals, zoneless), Ionic 9, TypeScript estricto |
| Gráficas | Chart.js 4 + ng2-charts |
| Idiomas | Español (México) e inglés con `@ngx-translate` |
| PWA | `@angular/service-worker`, manifiesto, iconos maskable, IndexedDB (`idb`) |
| Backend | Supabase: Auth, PostgreSQL con RLS, Realtime, Storage, Edge Functions |
| Hosting | GitHub Pages con despliegue por GitHub Actions |
| Nativo | Capacitor 9 (Android; iOS con una Mac) |
| Pruebas | Vitest (unitarias) y SQL contra PostgreSQL (RLS y restricciones) |

## Empezar en local

Requisitos: Node.js 22+, npm 10+. Opcional: PostgreSQL 16+ para las pruebas de base de datos.

```bash
npm install
cp .env.example .env      # pon tu SUPABASE_URL y la clave pública (anon / publishable)
npm start                 # http://localhost:4200
```

Sin `.env` la app arranca y muestra una pantalla de "Falta configurar el servidor".

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm start` | Servidor de desarrollo |
| `npm test` | Pruebas unitarias (dominio, mapeos, validadores) |
| `npm run test:db` | Aplica migraciones a un PostgreSQL local y corre las pruebas de RLS |
| `npm run build:pages` | Compilación de producción para GitHub Pages (`BASE_HREF`, por defecto `/retofit/`) |
| `npm run check:secrets` | Falla si el build contiene una clave secreta de Supabase |
| `npm run icons` | Regenera los iconos de la PWA (requiere Python + Pillow) |
| `npm run build:native` | Compila para la app nativa y la copia al proyecto de Capacitor (`npm run cap:android` abre Android Studio) |

## Documentación

- [ARCHITECTURE.md](ARCHITECTURE.md): capas, carpetas, flujo de datos y decisiones.
- [DATABASE.md](DATABASE.md): tablas, relaciones, RLS y cómo probarla.
- [DEPLOYMENT.md](DEPLOYMENT.md): configurar Supabase, Google y GitHub Pages desde cero.
- [ROADMAP.md](ROADMAP.md): fases y estado.
- [CHANGELOG.md](CHANGELOG.md): cambios por versión.
- [AGENTS.md](AGENTS.md): reglas para agentes de desarrollo y colaboradores.
