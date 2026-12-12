# Matriz Front–API

Cruce de [`mapa-pantallas.md`](mapa-pantallas.md) con la API real en `develop` (`f530bfb`). La disponibilidad de la API no implica que la pantalla Angular ya la consuma.

**Estado de API:** **D** publicada en `develop` · **FALTA**: operación real no expuesta. Las rutas bajo `/prototipo/api/v1/` no cuentan como API real.

## Transversal

| Aspecto | Situación |
|---|---|
| Autenticación (ADR-0011) | JWT con `Authorization: Bearer`; access 15 min, refresh 30 min con rotación y blacklist. `POST /api/v1/auth/token/`, `/auth/token/refresh/`, `/auth/logout/`: **D** |
| Usuario actual | `GET /api/v1/me/` (rol, nombre, carrera) para el menú por rol: **D** |
| Sobre de respuesta (ADR-0012) | `{success, message, data, errors, meta}`; el código de máquina va en `errors.code`: **D** |
| OpenAPI | Generado en `/api/v1/schema/` y `/api/v1/docs/`; no hay esquema versionado en el repo |
| CORS | Configurado para `http://localhost:4200` (`backend/config/settings.py`); para servir el frontend desde otro origen hay que configurarlo explícitamente. |

## Por pantalla

| Pantalla | Necesidad | Endpoint | Estado |
|---|---|---|---|
| E1 | Lista de mis prácticas | `GET /api/v1/practicas/` | D |
| E2 cabecera | Estado, tipo, subtipo, horas requeridas | `GET /api/v1/practicas/<id>/` | D |
| E2 cabecera | Entidad, tutores, período, fecha real de inicio | `GET /api/v1/practicas/<id>/?vista=estudiante` | D (#189, solo prácticas propias del estudiante) |
| E2 Resumen | Horas validadas, en revisión, requeridas | `GET /api/v1/practicas/<id>/horas/` | D (#127) |
| E2 Reportes | Reportes por semana | `GET /api/v1/practicas/<id>/reportes/` | D (#172–#174, detalle por semana; 404 fuera de alcance) |
| E2 Plan, E3 | Ver y enviar el plan | `GET/POST /api/v1/practicas/<id>/plan/` | D |
| E2 Informe, E6 | Ver y enviar el informe final del estudiante | `GET/POST /api/v1/practicas/<id>/informe-final/` | D |
| E4 | Crear reporte semanal | `POST /api/v1/practicas/<id>/reportes/` | D (JSON legado o `multipart/form-data` con `actividades` y `evidencias`: uno o más PDF de hasta 5 MB) |
| E5 | Detalle del reporte con observación | `GET /api/v1/reportes/<id>/` | D (actividades, versión, evidencias, devoluciones y confirmación de entidad) |
| E5 | Descargar evidencia PDF | `GET /api/v1/reportes/<id>/evidencias/<evidencia_id>/` | D (descarga autenticada; sin `/archivo/` ni URL pública) |
| E5 | Reenviar reporte devuelto | `POST /api/v1/reportes/<id>/reenviar/` | D (sin cuerpo o con PDF multipart como nueva versión) |
| T1 | Cola de pendientes | `GET /api/v1/pendientes/` | D (reportes de prácticas en curso e informes finales del estudiante) |
| T2 | Validar / devolver reporte | `POST /api/v1/reportes/<id>/validar/`, `/devolver/` | D (#123) |
| T2 | Aprobar / devolver plan | `POST /api/v1/planes/<id>/aprobar/`, `/devolver/` | D |
| T2 | Validar / devolver informe del estudiante | `POST /api/v1/informes-estudiante/<id>/validar/`, `/devolver/` | D |
| T3 | Mis tutorados | `GET /api/v1/practicas/` (filtrado por tutor) | D |
| T4, C3 | Detalle de práctica | `GET /api/v1/practicas/<id>/` | D |
| T5 | Evaluación final | `POST /api/v1/practicas/<id>/evaluacion/` | D (#196, tutor académico con asignación activa; sin informe comunitario devuelve `409` mientras siga pendiente P-01) |
| R1 | Mis practicantes | `GET /api/v1/practicas/` (tutor de entidad) | D |
| R2, R3 | Reportes por confirmar, confirmar | `GET /api/v1/practicas/<id>/reportes/`, `GET /api/v1/reportes/<id>/`, `POST /api/v1/reportes/<id>/confirmacion/` | D (el cliente filtra por `confirmacion: null`; no hay cola dedicada) |
| R4 | Informe externo de práctica laboral | `POST /api/v1/practicas/<id>/informe-externo/` | D para escritura; FALTA `GET`. Informe comunitario: P-01 |
| R5 | Incumplimiento | — | FALTA |
| C1 | Prácticas de la carrera con filtros | `GET /api/v1/practicas/` | D (sin filtros RF-06) |
| C2 | Alertas | `GET /api/v1/alertas/` | D (lectura de alertas visibles para el actor) |
| C3, D2 | Historial de estados | `GET /api/v1/practicas/<id>/historial/` | D (#197, Coordinación y Dirección por API; solo Dirección conectada en Angular real) |
| C3, C5 | Suspender, reanudar, cancelar | servicio `cambiar_estado_practica` sin vista HTTP pública | FALTA |
| C4 | Cerrar práctica | solo prototipo | FALTA |
| C6, A1, A2 | Consolidado y CSV | — | FALTA |
| C7 | Configuración de carrera | `PUT /api/v1/carreras/<codigo>/configuracion/` | D para escritura; FALTA `GET` para precargar el formulario |
| N1, N2 | Entidades y convenios | modelo `EntidadReceptora` sin API | FALTA |
| — | Asignar práctica y tutor | servicio `asignar_practica` sin vista | FALTA |

## Integración Angular en modo real

- **Estudiante:** plan e informe final ya usan la API. Los reportes semanales tienen listado, horas, alta, detalle, descarga y reenvío reales (#188, #191). Mis prácticas, la cabecera con la ficha ampliada y el Resumen ya están conectados (#192). El Tablero no está disponible en modo real, y el contrato aún no ofrece semana actual ni rezago.
- **Tutor académico:** la cola y la revisión de reportes e informes finales del estudiante están conectadas a la API (#180). Desde la cola también se accede a la evaluación final real (#196). La decisión sobre el plan tiene API, pero su pantalla de revisión aún no está conectada en modo real.
- **Tutor de entidad:** practicantes, pendientes y confirmación están conectados (#190). Informe externo e incumplimiento se muestran como no disponibles en modo real.
- **Dirección:** «Cierres de mi carrera» abre el selector de prácticas reales y consulta el historial de la elegida (#197).
- **Coordinación:** el historial, la configuración y los cambios de estado todavía no están conectados a la API real en Angular.

## Brechas y orden de integración

1. **Historial y evaluación:** se integraron en ese orden de dependencias de `develop`: primero evaluación (#196), luego historial (#197). Ambas rutas aparecen juntas en OpenAPI.
2. **RF-12 / C-17 (#200):** exponer la lectura de la configuración por carrera y modalidad para precargar el formulario de coordinación. Conservar el `PUT` existente y su alcance; cablear la pantalla real como corte de frontend.
3. **RF-13 / C-15 (#201):** exponer las tres acciones de coordinación sobre `cambiar_estado_practica`, con alcance por carrera, motivo obligatorio al suspender o cancelar y prueba de ausencia de cambios ante rechazo. Sin reimplementar las transiciones.
4. **Cierre y consolidado:** la publicación de RF-17 permite iniciar RF-09; no implementa el cierre ni resuelve sus precondiciones pendientes. RF-19 sigue a ambos. La persistencia del informe comunitario depende de P-01; el retorno a «en curso» por devolución del informe del estudiante sigue pendiente de P-05.
