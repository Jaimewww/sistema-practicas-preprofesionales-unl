# Trazabilidad APE 7 · Flujo «Registrar reporte semanal»

Feature prioritaria de la APE 7: **F-002 Registrar reporte semanal** del estudiante (HU-02, RF-02). Se eligió porque es la tarea más frecuente del rol con más usuarios (una vez por semana durante 16 semanas), tiene un requisito de usabilidad medible (RNF-07: primer reporte sin ayuda en menos de 5 minutos) y ya consume la API real.

Reglas visuales: [`design.md`](design.md). Prototipo y capturas: [`diseno/estudiante/ape007/`](diseno/estudiante/ape007/README.md).

## 1. Flujo de interacción

| Elemento | Valor |
| --- | --- |
| Actor | Estudiante con una práctica en curso |
| Objetivo | Declarar las horas y actividades de una semana con su evidencia en PDF |
| Ruta | `/estudiante/practica/reportes?p=<práctica>` → `/estudiante/reportes/nuevo?p=<práctica>` → `/estudiante/reporte?p=<práctica>&r=<reporte>` |
| Pantallas | E2 Pestaña Reportes (listado) → E4 Nuevo reporte semanal (formulario) → E5 Reporte semanal (detalle) |

```mermaid
flowchart LR
  E2["E2 · Reportes<br/>listado por semana"] -- "Nuevo reporte semanal" --> E4["E4 · Formulario<br/>semana, horas, actividades, PDF"]
  E2 -. "cargando / vacío / error" .-> EP2(["app-estado-pantalla"])
  E4 -- "Enviar" --> API{{"POST /practicas/{id}/reportes/"}}
  API -- "201" --> OK["Aviso de éxito<br/>+ «Ver el reporte»"]
  OK --> E5["E5 · Detalle<br/>estado En revisión"]
  API -- "400" --> V["Campos marcados<br/>se conserva lo escrito"]
  V --> E4
  API -- "409 semana duplicada" --> D["«La práctica ya tiene un reporte<br/>registrado para esa semana.»"]
  D -- "elegir otra semana" --> E4
  D -. "abrir el reporte enviado<br/>(solo prototipo)" .-> E5
  API -- "401" --> L["Iniciar sesión"]
  API -- "403 / 404" --> S["Ocultar acción / volver a elegir la práctica"]
```

| Paso | Acción de la persona | Respuesta esperada | Estado |
| --- | --- | --- | --- |
| 1 | Abre la pestaña Reportes | ve «Cargando…» y luego la tabla por semana con su insignia de estado | carga → éxito |
| 1b | No tiene reportes todavía | «Aún no hay reportes semanales. Registre las horas de su primera semana.» + botón «Nuevo reporte semanal» | vacío |
| 2 | Pulsa «Nuevo reporte semanal» | formulario de una columna; las reglas se ven junto a cada campo | — |
| 3 | Envía con datos incompletos | cada campo con error se marca con texto y se conserva lo escrito (400) | error |
| 4 | Envía una semana que ya reportó | aviso de error con el mensaje del backend traducido (409); se conserva lo escrito para elegir otra semana | error |
| 5 | Envía datos válidos | aviso de éxito, enlace «Ver el reporte»; el reporte queda «En revisión» | éxito |

En el 409, el flujo real (`NuevoReporteReal`) solo muestra el aviso. El acceso «abra el reporte ya enviado» existe solo en el prototipo ([`06-nuevo-reporte-semanal.html`](diseno/estudiante/06-nuevo-reporte-semanal.html)); por eso aparece punteado en el diagrama. Esa navegación queda fuera de este PR.

## 2. Trazabilidad feature → interfaz → componente → API

| Feature / requisito | Interfaz (prototipo) | Componente Angular | Servicio | Endpoint | Respuestas manejadas |
| --- | --- | --- | --- | --- | --- |
| HU-04 / RF-05 Consultar horas | E2 Resumen de horas | `app-practica-reportes-real` + `app-kpi-grid` | `ReportesEstudianteHttp.horas()` | `GET /api/v1/practicas/{id}/horas/` | 200, 403, 404 |
| HU-02 / RF-02 Listar reportes | [`04-reportes-semanales.html`](diseno/estudiante/04-reportes-semanales.html) | `app-practica-reportes-real` + `app-insignia` + `app-estado-pantalla` | `ReportesEstudianteHttp.reportes()` | `GET /api/v1/practicas/{id}/reportes/` | 200, vacío, 403, 404 |
| HU-02 / RF-02 Registrar reporte | [`06-nuevo-reporte-semanal.html`](diseno/estudiante/06-nuevo-reporte-semanal.html) | `app-nuevo-reporte-real` + `app-aviso` | `ReportesEstudianteHttp` (POST multipart) | `POST /api/v1/practicas/{id}/reportes/` | 201, 400, 401, 403, 404, 409 |
| HU-02 Ver el resultado | [`07-reporte-semanal.html`](diseno/estudiante/07-reporte-semanal.html) | `app-reporte-semanal-real` | `ReportesEstudianteHttp.reporte()` | `GET /api/v1/reportes/{id}/` | 200, 404 |

Fuentes en el código:

| Qué | Dónde |
| --- | --- |
| Rutas y modo real/simulado | `frontend/src/app/features/estudiante/estudiante.routes.ts` |
| Contrato HTTP verificado | `frontend/src/app/features/estudiante/reportes-estudiante.http.ts:13-21` |
| Mensajes y acción por código HTTP | `frontend/src/app/core/errores.ts` (`mensajeDeError`, `accionDeError`) |
| Mensaje del 409 | `backend/apps/reportes/models.py:34` (`MENSAJE_SEMANA_DUPLICADA`) |
| Matriz completa pantalla → endpoint | [`matriz-front-api.md`](matriz-front-api.md) |

## 3. Qué decide el frontend y qué decide el backend

| Regla | Frontend | Backend (efectiva) |
| --- | --- | --- |
| Un reporte por semana | avisa antes de enviar y traduce el 409 | `UniqueConstraint` y 409 |
| Horas de 1 a 168; ayudantía ≤ 10 | valida antes de enviar para ahorrar un viaje | valida en el serializer y el modelo |
| Solo el estudiante dueño registra | oculta la acción si no es su rol | 403 por permisos (RBAC, ADR 0004) |
| Evidencias PDF ≤ 5 MB | valida tipo y tamaño | valida otra vez al recibir |

El frontend nunca es la única barrera: si alguien omite la interfaz y llama a la API, el backend rechaza lo mismo.
