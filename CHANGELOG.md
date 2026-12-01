# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico.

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
