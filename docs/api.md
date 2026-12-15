# API base v1 — contrato

**Fecha**: 2026-10-21 | **Estado**: contrato adoptado | **Arquitectura**: [docs/arquitectura.md](arquitectura.md) (monolito modular, DTO, Facade)

**Dos APIs conviven.** La **API real** (`/api/v1/`, DRF + JWT, §2, §4, §5 y §10) autentica con `Authorization: Bearer` y nunca obedece `X-Rol`. El **demo del prototipo** vive en `/prototipo/api/v1/` (§6, §8 y §9) y es lo que describen los dos párrafos siguientes.

**Alcance del demo: datos sintéticos, solo con `DEBUG=True`.** `X-Rol` selecciona una persona de ejemplo y no autentica usuarios. No hay base de datos ni RBAC de producción en este incremento: los reportes del demo (E4, formulario del prototipo) viven solo en la sesión del navegador que los envía —el endpoint real de reportes de §5 sí persiste en la base—, las decisiones de validación en una cookie firmada del mismo navegador (§6), los cambios del coordinador en otra (§8) y las legalizaciones de la Secretaría en una tercera (§9). Con `DEBUG=False` los endpoints devuelven `404`, incluso con ese header.

El API del prototipo sirve JSON con `JsonResponse` de Django — el mismo patrón del endpoint `/health/` — **sin Django REST Framework** (decisión de [research.md](../specs/001-seguimiento-practicas/research.md), Tema 1). Los prototipos de pantalla la incorporan progresivamente: cada aporte entrega una funcionalidad nueva con su endpoint, sus tests y su uso en las pantallas.

## 1. Convenciones

| Regla | Detalle |
| --- | --- |
| Base | API real: `/api/v1/` (versionada: los cambios de contrato que rompen clientes van a `/api/v2/`, nunca se muta v1). Demo del prototipo: `/prototipo/api/v1/`, fuera del prefijo de la API real (#102, [ADR 0011](adr/0011-metodo-de-autenticacion-de-la-api.md)) |
| Formato | Respuestas de las vistas API: `application/json`. Una URL sin ruta coincidente (p. ej. ID `abc` o negativo) y el bloqueo con `DEBUG=False` usan el `404` HTML de Django. |
| Identidad y rol | **Prototipo**: el rol se emula con el header `X-Rol` (`estudiante`, `tutor_academico`, `tutor_entidad`, `coordinador`); sin header → `401`. El historial (§9.1) acepta además `director` y la legalización (§9.2) `secretaria`, solo en esas rutas: en las anteriores esos dos valores siguen respondiendo `401`. **API real**: JWT con `Authorization: Bearer <access>` (RNF-01, [ADR 0011](adr/0011-metodo-de-autenticacion-de-la-api.md), §10); `X-Rol` se ignora: una ruta de negocio con `X-Rol` y sin token responde `401`, con `DEBUG` encendido o apagado. La sesión de Django queda solo para el admin. |
| Aislamiento | La fachada filtra por rol, carrera y practicantes asignados (RF-11); el filtrado se aplica en la consulta, no en la vista |
| Escritura | `POST` crea, `PUT` reemplaza, `PATCH` cambia parcialmente; **no existe `DELETE`** (RF-10: el historial es inalterable; se cancela o devuelve) |
| Idempotencia | `GET`/`PUT` idempotentes; `POST` no |

## 2. Contrato de errores (JSON)

Todo error de la API DRF (`/api/v1/`, [ADR 0012](adr/0012-contrato-universal-de-respuesta.md)) usa el envelope universal; el código de máquina vive en `errors.code`:

```json
{
  "success": false,
  "message": "Solicitud inválida.",
  "data": null,
  "errors": {
    "detail": "No se puede validar un reporte ya cerrado.",
    "code": "transicion_invalida"
  },
  "meta": {}
}
```

- `errors.code` es un identificador estable y legible por máquina: el cliente decide con él, no con el texto de `detail`.
- La validación por campos es la excepción: `400` con `errors = {campo: [textos]}` y `message: "Datos inválidos."`, sin `code`.
- `401` y `404` son genéricos a propósito (no revelan el motivo de la autenticación ni si el recurso existe). `403` y el resto de `APIException` conservan el `detail` que escribió el servidor.
- El `500` nunca expone trazas ni datos internos (`detail` genérico, `code: error_interno`).
- El handler marca la transacción para rollback (`set_rollback`) en toda respuesta de error.

| HTTP | `errors.code` | `message` | Cuándo |
| --- | --- | --- | --- |
| `400` | — (`{campo: [textos]}`) | `Datos inválidos.` | Validación por campo |
| `400` | `parse_error` (antes `solicitud_malformada`) | `Solicitud inválida.` | El cuerpo leído no es JSON válido ni un objeto JSON |
| `401` | `no_autenticado` (antes `sin_sesion`) | `Autenticación requerida.` | Falta identidad (sin token), el token es inválido, vencido o revocado, o la cuenta está inactiva, borrada o no guardada; detalle genérico |
| `403` | `permiso_denegado` (antes `fuera_de_rol`) | `Permiso denegado.` | La acción o el recurso no corresponden al rol (RNF-02): nunca se altera nada |
| `404` | `no_encontrado` (antes `recurso_inexistente`) | `Recurso no encontrado.` | El recurso no existe o no es visible para el actor; detalle genérico. En `POST …/reportes/` la práctica inexistente y la de otro estudiante responden idéntico |
| `429` | `demasiadas_solicitudes` | `Demasiadas solicitudes.` | Más de 5 intentos por minuto en `POST /api/v1/auth/token/` (§10); `Retry-After` indica los segundos de espera |
| `405` | `method_not_allowed` (antes `metodo_no_permitido`) | `Solicitud inválida.` | Método no admitido; `Allow` indica el permitido. `HEAD` no lleva cuerpo |
| `409` | `transicion_invalida` (u otro código propio) | `Solicitud inválida.` | La transición de estado no está en la tabla (RF-09, RF-13); p. ej. validar lo ya cerrado, cerrar sin requisitos |
| `409` | `practica_no_en_curso` | `Solicitud inválida.` | `POST …/reportes/` y `POST …/inicio/` sobre una práctica que no está «en curso» (asignada, suspendida, en revisión final, cerrada o cancelada) |
| `409` | `practica_no_en_curso` | `Solicitud inválida.` | `POST /api/v1/reportes/<id>/validar/`, `…/devolver/` o `…/reenviar/` cuando la práctica del reporte está suspendida, cancelada, cerrada (o en cualquier estado distinto de «en curso»; CU-01 2b), §5.1 y §5.2 |
| `409` | `semana_duplicada` | `Solicitud inválida.` | `POST …/reportes/` de una semana que ya tiene reporte |
| `409` | `practica_no_admite_plan` | `Solicitud inválida.` | `POST /api/v1/practicas/<id>/plan/`, `/api/v1/planes/<id>/aprobar/` o `…/devolver/` con la práctica fuera de «asignada» y «en curso» (suspendida, en revisión final, cerrada o cancelada), §5.4 |
| `409` | `plan_no_reenviable` | `Solicitud inválida.` | `POST /api/v1/practicas/<id>/plan/` con la última versión «en revisión» o «aprobado»: solo se reenvía tras una devolución, §5.4 |
| `409` | `plan_no_en_revision` | `Solicitud inválida.` | `POST /api/v1/planes/<id>/aprobar/` o `…/devolver/` sobre un plan que ya se decidió («aprobado» o «devuelto»), §5.4 |
| `409` | `practica_no_en_revision_final` | `Solicitud inválida.` | `POST /api/v1/practicas/<id>/informe-final/`, `POST /api/v1/practicas/<id>/evaluacion/` (§5.5) o `POST /api/v1/practicas/<id>/cierre/` (§4.3) cuando la práctica no está «en revisión final» (incluye reintento de cierre sobre «cerrada») |
| `409` | `requisitos_cierre_incompletos` | `Solicitud inválida.` | `POST /api/v1/practicas/<id>/cierre/` (§4.3) cuando falta uno o más requisitos obligatorios de RF-09 (`errors.faltantes` detalla cada requisito pendiente, incluido el bloqueo de modalidad comunitaria por P-01) |
| `409` | `falta_informe_externo` | `Solicitud inválida.` | Vista `EvaluacionFinalView` (§5.5) cuando falta el informe externo del tutor de entidad (laboral) o el informe del proyecto de vinculación (comunitaria, P-01) |
| `409` | `falta_informe_estudiante` | `Solicitud inválida.` | Vista `EvaluacionFinalView` (§5.5) cuando falta el informe final del estudiante validado (`InformeEstudiante`) |
| `409` | `evaluacion_ya_registrada` | `Solicitud inválida.` | `POST /api/v1/practicas/<id>/evaluacion/` (§5.5) sobre una práctica que ya tiene evaluación final |
| `422` | `dato_invalido` | `Solicitud inválida.` | Solo en las rutas del prototipo: JSON válido que viola una regla de negocio (evidencia > 5 MB o no PDF, RNF-05; devolución sin observación). En la API DRF la ayudantía > 10 h (RF-15, Art. 341) es `400` por campo |
| `500` | `error_interno` | `Error interno del servidor.` | Error no previsto; sin detalles internos |

Los códigos de dominio (`transicion_invalida`, `dato_invalido`, …) son el `default_code` de la `APIException` correspondiente y se conservan tal cual en `errors.code`.

> **Rutas del prototipo.** #101 (#78) sustituyó por vistas DRF con el envelope las tres rutas de práctica: `GET /api/v1/practicas/`, `GET /api/v1/practicas/<id>/` y `POST /api/v1/practicas/<id>/reportes/` (§4 y §5). Las **rutas retiradas del demo** son esas tres: ya no existen como vistas de Django plano ni aceptan `X-Rol`. Las demás rutas JSON del demo (alertas y cierre §8, historial y legalización §9, y `PATCH …/pendientes/<clave>/` §6) **se movieron a `/prototipo/api/v1/`** en #102 para que ninguna ruta de la API real comparta prefijo con un mecanismo sin identidad; siguen siendo vistas de Django plano con `X-Rol` y responden la forma anterior `{"error": {"code", "message", "recurso"}}` con los códigos antiguos (`sin_sesion`, `fuera_de_rol`, `recurso_inexistente`, `solicitud_malformada`, `metodo_no_permitido`, `transicion_invalida`, `dato_invalido`, `error_interno`) hasta que se migren. Los ejemplos y tablas de §6–§9 describen ese prototipo con las rutas nuevas; las tres rutas reales viven en §4 y §5. La ruta vieja (`/api/v1/alertas/`, etc.) responde `404`.

## 3. Recursos y aportes

Cada aporte entrega **una funcionalidad nueva** con: endpoint, tests (test-first) y su incorporación en las pantallas del prototipo (o la creación de las vistas que falten, con el estilo del #48).

| Aporte (orden) | Funcionalidad | Endpoints | Pantallas donde se incorpora |
| --- | --- | --- | --- |
| 1 — **API base + consulta de prácticas** (Jaime) | Consultar prácticas, estado y horas por rol (HU-04, HU-05) en JSON | `GET /api/v1/practicas/` · `GET /api/v1/practicas/<id>/` | Índice `/prototipo/` (nuevo: lista pantallas + API v1) · **real desde #101 (#78), ver §4** |
| 2 — **Validaciones** (Ivett; reportes reales: Jaime, #122) | Validar o devolver planes/reportes/informes con observación (RF-03, RF-04) | Demo: `PATCH /prototipo/api/v1/pendientes/<clave>/` (§6). **Real para reportes semanales desde #122, ver §5.1**: `GET /api/v1/pendientes/` · `POST /api/v1/reportes/<id>/validar/` · `POST /api/v1/reportes/<id>/devolver/`. **Real para planes desde S8, ver §5.4**: `POST /api/v1/planes/<id>/aprobar/` · `…/devolver/`. **Real para informes finales del estudiante**, ver §5.6 | T2 (Revisar): muestra bajo el formulario el JSON de la respuesta; sin observación → `422` en el demo, `400` en la API real · **implementado (#60)**, ver §6 |
| 3 — **Alertas y cierre** (Melissa) | Alertas activas del actor (RF-07) y cierre con guard (RF-09) | `GET /prototipo/api/v1/alertas/` · `POST /prototipo/api/v1/practicas/<id>/cierre/` | C2 (Alertas): contador del badge; C4 (Cerrar): el guard responde qué falta |
| 4 — **Historial y legalización** (Doménica) | Historial inalterable (RF-10, HU-09) y marcaje de anexos (RF-04) | `GET /prototipo/api/v1/practicas/<id>/historial/` · `POST /prototipo/api/v1/anexos/<id>/legalizacion/` | D2 (detalle del director): pestaña de historial; S2 (Secretaría) · **implementado (#62), ver §9** |
| 5 — **Reportes semanales** (Alejandro, #64) | Registrar horas por semana (RF-02, RF-15). **Real desde #101 (#78), ver §5**; desde C-03 (#157) suma actividades, evidencias PDF privadas y versionadas (RNF-05), lista, detalle ampliado y descarga autenticada (§5, §5.2) | `GET`/`POST /api/v1/practicas/<id>/reportes/` · `GET /api/v1/reportes/<id>/` · `GET /api/v1/reportes/<id>/evidencias/<evidencia_id>/` | E4 (Nuevo reporte semanal) |

## 4. Consulta de prácticas (#101, #78)

`GET /api/v1/practicas/` y `GET /api/v1/practicas/<id>/` son vistas DRF reales (ya no el demo con `X-Rol`): leen la base y devuelven el envelope de §2. Cada actor ve solo las filas de su alcance (RF-11, `practicas_visibles_para`): el estudiante sus prácticas, el tutor académico las que tiene asignadas, el tutor de la entidad las laborales vinculadas, y coordinador, director y secretaría las de su carrera. Sin token (o con cuenta inactiva o no guardada) la respuesta es `401`: no hay filas que ver.

| Respuesta | Cuándo |
| --- | --- |
| `200` + `data` con la lista de tarjetas | Lista; vacía si el actor no ve ninguna |
| `200` + `data` con una tarjeta (`id`, `estudiante_id`, `tipo`, `subtipo`, `estado`, `horas_requeridas`) | Detalle de una práctica visible |
| `404 no_encontrado` | El detalle no existe **o** está fuera del alcance del actor; las dos respuestas son idénticas |

En ambas lecturas, el estudiante autenticado puede pedir `?vista=estudiante` para ampliar la tarjeta de sus propias prácticas. Se agregan `periodo` (con fechas), `entidad`, `tutor_academico` vigente, `tutor_entidad` y `fecha_inicio_real`. Los valores aún no registrados aparecen como `null`. No devuelve la semana actual ni las horas acumuladas; para las horas, usá `/api/v1/practicas/<id>/horas/`. Para cualquier otro rol, sin el parámetro o con otro valor, la tarjeta base no cambia.

El contrato queda en `/api/v1/schema/` y `/api/v1/docs/` (Swagger), con 200 y 404 documentados para el detalle; con `DEBUG` apagado ambos exigen un access token (§10). Las rutas de demo equivalentes (lista y detalle con `{"practicas": [...]}`) **se retiraron**.

Desde C-03 (#157) los reportes de una práctica se leen en la API real con `GET /api/v1/practicas/<id>/reportes/` y `GET /api/v1/reportes/<id>/` (§5, «Lectura de reportes y evidencias»), con el mismo alcance de filas; el tutor académico sigue viendo su cola de reportes en revisión con `GET /api/v1/pendientes/` (§5.1).

### 4.1 Fecha real de inicio de la práctica (T11, RF-11)

```bash
curl -s -X POST -H 'Authorization: Bearer <access>' -H 'Content-Type: application/json' \
  -d '{"fecha": "2026-04-06"}' \
  http://127.0.0.1:8000/api/v1/practicas/1/inicio/
```

`POST /api/v1/practicas/<id>/inicio/` registra la fecha real de inicio que declara el **coordinador activo de la carrera de la práctica**. Es el adaptador HTTP fino del servicio de dominio de T10: no añade reglas de negocio, no cambia el estado ni el `HistorialEstado` y no toca `fecha_registro`.

- **Cuerpo**: `application/json` con exactamente una clave, `fecha` (`AAAA-MM-DD`, sin hora, no posterior a hoy). Cualquier otra clave —incluidas `id`, `estado`, `fecha_inicio_real` o la práctica— se rechaza con `400` en su clave: el cuerpo nunca elige la fila ni el autor.
- **Actor**: siempre el usuario autenticado del servidor (JWT, §10); el cuerpo no puede atribuirse la declaración.
- **Orden de las comprobaciones**: `401` (sin identidad) → `403` (rol distinto de coordinador, aunque la práctica no exista y el cuerpo esté malformado) → `404` (práctica inexistente **o** de otra carrera) → cuerpo → `409`/`400` del dominio. El rol y el alcance de carrera se resuelven antes de leer el cuerpo.

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `200` + `data = {id, fecha_inicio_real}` | — | Fecha registrada; también cuando repite exactamente la fecha ya guardada (no reescribe nada) |
| `400` | — (`{fecha: [textos]}`) | `fecha` ausente, con hora, con formato inválido, futura, o una segunda fecha **distinta** de la ya registrada. El mensaje de la segunda fecha no incluye la fecha guardada |
| `400` | — (`{campo: [texto]}` / `non_field_errors`) | Cuerpo que no es objeto JSON o con claves distintas de `fecha` |
| `400` | `parse_error` | El cuerpo no es JSON válido |
| `401` | `no_autenticado` | Sin token, con token inválido o de una cuenta inactiva o borrada |
| `403` | `permiso_denegado` | El actor no es coordinador (estudiante, tutores, director, Secretaría) |
| `404` | `no_encontrado` | La práctica no existe **o** no es de la carrera del coordinador: respuesta idéntica, sin revelar existencia, aunque el cuerpo venga malformado |
| `409` | `practica_no_en_curso` | La práctica no está «en curso» (asignada, suspendida, en revisión final, cerrada o cancelada) |
| `500` | `error_interno` | Una clave de dominio no prevista por el adaptador: falla cerrado y no publica el mensaje del dominio |

- **Sin reemplazo**: la fecha se declara una vez. Una segunda fecha distinta se rechaza en `fecha` sin escribir, y repetir la misma devuelve `200` con la fecha guardada en lugar de reescribir la fila.
- **Rechazo sin efectos**: ningún error cambia la práctica, su estado, sus motivos ni el historial. Tampoco cambia `fecha_inicio_real`.
- **Contrato OpenAPI**: la operación se publica en `/api/v1/schema/` y `/api/v1/docs/` con `jwtAuth`, cuerpo `RegistrarInicioPractica` (`fecha`) y respuestas `200`, `400`, `401`, `403`, `404` y `409`; las rutas `GET` de prácticas conservan su contrato sin cambios.
- **Fuera de este aporte**: validar que la fecha caiga dentro del período, admitir correcciones y usar la fecha para el calendario de reportes y las alertas de RF-07 (T12).

### 4.2 Configuración de carrera y transiciones de coordinación (RF-12, RF-13)

- **RF-12 (C-17):** `PUT /api/v1/carreras/<codigo>/configuracion/` guarda una modalidad. `GET` en la misma ruta lee, sin escribir, la configuración vigente de cada modalidad. Ambas operaciones requieren JWT y están limitadas al coordinador de esa carrera.
- **Lectura:** `200` con `data` en orden `laboral`, `comunitaria`. Cada elemento contiene `modalidad` y `configuracion`: la misma fila que devuelve `PUT`, o `null` si no hay una vigente. Se ignoran filas con vigencia futura y, si coinciden las fechas, gana el mayor `id`. Sin JWT: `401`; rol o carrera ajenos: `403`; código de carrera inexistente: `404`. Conectar el formulario Angular queda fuera de este aporte.
- **RF-13 (C-15):** `POST /api/v1/practicas/<id>/suspension/` (en curso → suspendida), `/reanudacion/` (suspendida → en curso) y `/cancelacion/` (suspendida → cancelada). Solo el coordinador activo de la carrera puede ejecutarlas. No exponen el cierre de RF-09.
- **Cuerpo y respuesta:** `motivo` no vacío para suspender y cancelar; opcional al reanudar. `200` con `id`, `estado` y `estado_display`; una transición correcta registra su autor y motivo en el historial. `400` para cuerpo o motivo inválidos, `401` sin JWT, `403` para rol ajeno, `404` para práctica inexistente o fuera de la carrera y `409` si el estado no permite la acción. Los rechazos no cambian la práctica ni su historial.

### 4.3 Cierre condicionado de la práctica (RF-09, #204)

```bash
curl -s -X POST -H 'Authorization: Bearer <access>' \
  http://127.0.0.1:8000/api/v1/practicas/1/cierre/
```

`POST /api/v1/practicas/<id>/cierre/` ejecuta el cierre condicionado real de una práctica en estado `en_revision_final` (distinto de la ruta demo `/prototipo/api/v1/practicas/<id>/cierre/` de §8 y de las transiciones de RF-13). Solo el **coordinador activo de la carrera de la práctica** puede cerrarla.

- **Cuerpo**: no requiere cuerpo (acepta petición vacía o `{}`). Cualquier clave enviada o cuerpo que no sea objeto JSON responde `400`.
- **Requisitos obligatorios (guard de RF-09)**:
  1. **Horas requeridas validadas**: la suma de reportes en estado `validado` alcanza `horas_requeridas` (los reportes `en_revision` o `devuelto` no cuentan).
  2. **Informe final del estudiante validado**: la última versión de `InformeEstudiante` está en estado `validado`.
  3. **Informe externo registrado**: existe `InformeFinal` para la práctica. **Dependencia P-01 (modalidad comunitaria)**: esta condición **no se omite** en prácticas comunitarias; mientras P-01 siga pendiente para registrar el informe del proyecto de vinculación, el cierre comunitario responde `409 requisitos_cierre_incompletos` indicando en `errors.faltantes.informe_externo` que falta el informe del proyecto de vinculación.
  4. **Evaluación final registrada**: existe `EvaluacionFinal` para la práctica. El cierre **conserva el resultado** de la evaluación, tanto `aprobada` (≥ 70 %) como `no_aprobada` (< 70 %, p. ej. `69.99 %`).
- **Efectos**: pasa `Practica.estado` de `en_revision_final` a `cerrada` y registra una única entrada en `HistorialEstado` con el coordinador autenticado como autor. Ante cualquier rechazo (`400`, `401`, `403`, `404`, `409`), no modifica el estado ni escribe historial.

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `200` + `data = {id, estudiante_id, tipo, subtipo, estado, horas_requeridas, evaluacion}` | — | Práctica cerrada (`estado: "cerrada"`) conservando `evaluacion` (`id`, `practica_id`, `porcentaje`, `resultado`, `autor_id`, `fecha`) |
| `400` | — (`{campo: [texto]}` / `non_field_errors`) | Cuerpo no objeto JSON o con claves no admitidas |
| `401` | `no_autenticado` | Sin token JWT válido o cuenta inactiva |
| `403` | `permiso_denegado` | El actor no tiene rol `coordinador` |
| `404` | `no_encontrado` | La práctica no existe **o** pertenece a otra carrera; ambos casos responden idéntico |
| `409` | `practica_no_en_revision_final` | La práctica no está en `en_revision_final` (incluye un segundo intento sobre una práctica ya `cerrada`) |
| `409` | `requisitos_cierre_incompletos` | Falta uno o más requisitos obligatorios; `errors.faltantes` devuelve un mapa con cada requisito faltante (`horas_validadas`, `informe_estudiante`, `informe_externo`, `evaluacion_final`) y su detalle |
| `500` | `error_interno` | Clave de dominio no prevista (fallo cerrado sin exponer detalles) |

- **Contrato OpenAPI**: publicado en `/api/v1/schema/` y `/api/v1/docs/` con `jwtAuth` y respuestas `200`, `400`, `401`, `403`, `404` y `409`.
- **Fuera de este aporte**: pantalla Angular de cierre, consolidado RF-19 y transiciones RF-13 (#201).

## 5. Registro de reportes semanales (#101, #78)

`POST /api/v1/practicas/<id>/reportes/` registra el reporte de una semana. Admite dos cuerpos:

- **JSON legado** (`Content-Type: application/json`, sin cambios): exactamente dos campos, `semana` (entero ≥ 1) y `horas_reportadas` (entero de 1 a 168). El reporte queda sin actividades ni evidencias.
- **Multipart** (`multipart/form-data`, C-03, #157): `semana` y `horas_reportadas` con las mismas reglas, más `actividades` (texto obligatorio) y `evidencias` (uno o más archivos en la misma clave). Cada archivo debe ser PDF —extensión `.pdf` y firma `%PDF-`— de hasta 5 MB (RNF-05, ADR 0005): 5 MB exactos se aceptan y un byte más se rechaza. Los PDF se guardan como la versión 1 del reporte, con el estudiante autenticado como autor y estado de revisión `en_revision`.

En los dos cuerpos cualquier otro campo —incluidos los que fija el servidor: `estado`, `requiere_revision`, `autor` o `estado_revision`— se rechaza con `400` en su clave.

```bash
curl -s -X POST -H 'Authorization: Bearer <access>' \
  -F semana=3 -F horas_reportadas=12 -F 'actividades=Pruebas del módulo de reportes' \
  -F evidencias=@semana3.pdf -F evidencias=@anexo.pdf \
  http://127.0.0.1:8000/api/v1/practicas/1/reportes/
```

El servidor decide en este orden y no escribe nada hasta el final; la práctica se busca dentro de una transacción con `select_for_update` para que dos envíos simultáneos no se crucen:

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `201` + el reporte | — | Reporte válido: nace `en_revision`, con `requiere_revision` |
| `401` | `no_autenticado` | Sin actor autenticado, o actor inactivo o no guardado |
| `403` | `permiso_denegado` | El actor no es estudiante (tutor, coordinador, director, Secretaría) |
| `404` | `no_encontrado` | La práctica no existe **o** es de otro estudiante: respuesta idéntica, sin revelar existencia |
| `409` | `practica_no_en_curso` | La práctica no está «en curso» (asignada, suspendida, en revisión final, cerrada o cancelada); «en curso» implica plan aprobado |
| `400` | — (`{campo: [textos]}`) | Cuerpo que no es objeto (`non_field_errors`), campo no admitido, `semana` u `horas_reportadas` < 1, horas > 168, ayudantía > 10 h (Art. 341) |
| `400` | — (`{campo: [textos]}`) | Solo multipart: `evidencias` ausente o vacía («Adjunte al menos un archivo PDF.»); `actividades` ausente o en blanco («Describa las actividades realizadas en la semana.»); un archivo que no es PDF (««nombre»: solo se admiten archivos PDF.») o que supera 5 MB (««nombre» supera el máximo de 5 MB por archivo.») |
| `409` | `semana_duplicada` | La semana ya tiene un reporte (también cuando la restricción única de la base atrapa una carrera entre dos envíos) |

- **`requiere_revision`**: `true` cuando `horas_reportadas` > 40 (se identifica para revisión del tutor, spec escenario S5); la ayudantía ≤ 10 h nunca lo activa. Se calcula en el servidor.
- **Respuesta `201`**: `data` = `{id, practica_id, semana, horas_reportadas, estado, requiere_revision, fecha_registro}`, la misma para JSON y multipart; las actividades y las evidencias se leen en el detalle.
- **Rechazo sin efectos**: ningún error cambia filas ni contadores. En multipart todos los PDF se validan antes de escribir y, si una escritura posterior falla, los archivos ya guardados se borran y la transacción revierte las filas: un rechazo no deja filas ni archivos.

```bash
curl -s -X POST -H 'Content-Type: application/json' \
  -d '{"semana": 3, "horas_reportadas": 12}' \
  http://127.0.0.1:8000/api/v1/practicas/1/reportes/   # sin Authorization: Bearer -> 401
```

**Lectura de reportes y evidencias (C-03, #157).** Dos lecturas multirrol con el alcance de filas de §4 (`practicas_visibles_para`); sin token responden `401` y fuera de alcance, `404 no_encontrado` idéntico al de un id inexistente:

- `GET /api/v1/practicas/<id>/reportes/` — `200` con la lista de detalles de la práctica, por semana y sin paginar.
- `GET /api/v1/reportes/<id>/` — `200` con el detalle de un reporte.

Cada detalle trae los campos legados `id`, `semana`, `horas_reportadas`, `estado`, `fecha_registro` y `devolucion` (§5.1), más `actividades` (vacío en el alta JSON), `version` (la vigente: la mayor de sus evidencias, o 1 sin ninguna), `evidencias` de todas las versiones y `devoluciones` (todas las devoluciones `{observacion, autor_id, fecha}`, de la más antigua a la última). Cada evidencia es `{id, version, autor_id, estado_revision, nombre, tamano_bytes, subida_en, descarga}`: `autor_id` es quien subió esa versión y `estado_revision` (`en_revision`, `validado` o `devuelto`) es el de esa versión.

Ambas lecturas incluyen `confirmacion`: `null` si el reporte todavía no fue confirmado por un tutor de entidad, u objeto `{tutor_entidad_id, fecha}` con el ID del tutor que confirmó y la fecha ISO 8601. Esta confirmación es independiente de `estado` y no amplía el alcance de filas de las lecturas.

`descarga` es la ruta autenticada `GET /api/v1/reportes/<id>/evidencias/<evidencia_id>/`, la única salida del archivo: no hay `MEDIA_URL` ni URL pública. Responde `200` con `Content-Type: application/pdf` como adjunto con el nombre original; sin token, `401 no_autenticado`; y una evidencia de una práctica fuera del alcance, de otro reporte, inexistente o cuyo archivo falta o no se puede leer responden el mismo `404 no_encontrado`.

### 5.1 Validación del reporte por el tutor académico (#122, RF-03, RF-04)

Tres vistas DRF reales con el envelope de §2, solo para el **tutor académico** con asignación activa (`hasta` nulo) en la práctica del reporte; el staff no evita la regla. Cada decisión registra una `Validacion` con autor y fecha (RF-04) sobre la misma fila del reporte, y copia la decisión (`validado` o `devuelto`) al `estado_revision` de las evidencias de la versión vigente; las versiones anteriores conservan el suyo y un reporte sin evidencias no cambia ninguna.

- `GET /api/v1/pendientes/` — cola del tutor. Para los reportes semanales, lista los que están `en_revision` en sus prácticas asignadas **en curso** (CU-01 2b), del más reciente al más antiguo, con `{id, practica_id, semana, horas_reportadas, estado}`. La cola también incluye entradas de informes finales del estudiante, ver §5.6.
- `POST /api/v1/reportes/<id>/validar/` — sin cuerpo; deja el reporte «validado» (decisión `aprobado`). No cambia el plan ni el estado de la práctica.
- `POST /api/v1/reportes/<id>/devolver/` — cuerpo JSON `{"observacion": "…"}` obligatorio (no vacío tras recortar espacios); deja el reporte «devuelto» para que el estudiante lo corrija y reenvíe.

Ambos `POST` responden `200` con `data` = `{id, practica_id, semana, horas_reportadas, estado}`. Primero el permiso, después el estado; la primera comprobación que falla responde y un rechazo no escribe nada:

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `401` | `no_autenticado` | Sin actor autenticado |
| `403` | `permiso_denegado` | El actor no es tutor académico |
| `400` | — (`non_field_errors`) | Solo `devolver`: el cuerpo no es un objeto JSON (`[1]`, `"x"`, `7`) |
| `404` | `no_encontrado` | El reporte no existe **o** no es de una práctica asignada al tutor: respuesta idéntica, sin revelar existencia |
| `400` | — (`{"observacion": [texto]}`) | Solo `devolver`: observación ausente o vacía |
| `409` | `practica_no_en_curso` | La práctica del reporte no está «en curso» (suspendida, cancelada, cerrada…; CU-01 2b, `spec.md` §CU-01) |
| `409` | `reporte_no_en_revision` | El reporte no está «en revisión» (ya validado o devuelto) |

### 5.2 Reenvío del reporte devuelto por el estudiante (#124, HU-03)

`POST /api/v1/reportes/<id>/reenviar/` — solo el **estudiante** de la práctica del reporte. Vuelve la **misma fila** de «devuelto» a «en revisión» para que el tutor la decida otra vez. No crea una fila de reporte nueva, no escribe `Validacion` (reenviar no es validar), no renueva `fecha_registro` y conserva la observación de la devolución. Corregir `semana` u `horas_reportadas` no forma parte de esta ruta. Admite dos cuerpos:

- **Sin cuerpo** (legado, sin cambios): solo cambia el estado.
- **Multipart** (`multipart/form-data`, C-03, #157) con `evidencias` (uno o más PDF de hasta 5 MB, mismas reglas que el alta de §5): además guarda los PDFs como la versión siguiente (`version` vigente + 1), con el estudiante como autor y `estado_revision` `en_revision`. Las versiones anteriores, su `autor_id` y su `estado_revision` (por ejemplo `devuelto`) y la observación de la devolución se conservan.

Responde `200` con `data` = `{id, practica_id, semana, horas_reportadas, estado}` en los dos casos. Primero el permiso, después el cuerpo multipart y el estado; un rechazo no escribe filas ni archivos:

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `401` | `no_autenticado` | Sin actor autenticado, o actor inactivo o no guardado |
| `403` | `permiso_denegado` | El actor no es estudiante |
| `404` | `no_encontrado` | El reporte no existe **o** es de otro estudiante: respuesta idéntica, sin revelar existencia |
| `400` | — (`{campo: [textos]}`) | Solo multipart: `evidencias` ausente o vacía («Adjunte al menos un archivo PDF.»), o un archivo que no es PDF o supera 5 MB |
| `409` | `practica_no_en_curso` | La práctica del reporte no está «en curso» (suspendida, cancelada, cerrada…; CU-01 2b) |
| `409` | `reporte_no_devuelto` | El reporte no está «devuelto»: solo se reenvía después de una devolución |

### 5.3 Horas acumuladas de una práctica (#126, RF-05, HU-04)

`GET /api/v1/practicas/<id>/horas/` — lectura multirrol de solo lectura: no exige un rol concreto, sino que la práctica esté en el alcance de filas del actor (`practicas_visibles_para`, el mismo de §4). Calcula sobre los reportes guardados, sin escribir ni acumular contadores aparte, y compara las horas validadas con las requeridas (RF-05).

`200` con `data`:

| Campo | Cálculo |
| --- | --- |
| `horas_validadas` | Suma de `horas_reportadas` de los reportes «validado» |
| `horas_en_revision` | Suma de `horas_reportadas` de los reportes «en revisión» |
| `horas_requeridas` | `horas_requeridas` de la práctica (copiado al asignarla) |
| `horas_faltantes` | `max(0, horas_requeridas - horas_validadas)` |
| `semana_en_revision` | `true` si algún reporte no devuelto supera 40 h (40 exactas no lo encienden) |

Un reporte «devuelto» no suma en ningún total ni enciende la señal.

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `401` | `no_autenticado` | Sin actor autenticado, o actor inactivo o no guardado |
| `404` | `no_encontrado` | La práctica no existe **o** está fuera del alcance del actor: respuesta idéntica, sin revelar existencia |

### 5.4 Plan de actividades (S8, HU-01, RF-01, RF-03)

Cuatro operaciones DRF reales con el envelope de §2 sobre los servicios de T024 (`enviar_plan`, `devolver_plan`, `aprobar_plan`). La versión es incremental por devolución: devolver deja la misma fila «devuelto» y la versión siguiente nace cuando el estudiante reenvía. El plan no guarda fechas propias: `fecha_validacion` y `observacion` son las de la última `Validacion` del plan (`null` mientras nadie decidió; `""` en la observación de una aprobación).

`data` de un plan = `{id, practica_id, version, contenido, estado, observacion, fecha_validacion}`; `estado` es `en_revision`, `aprobado` o `devuelto`.

- `GET /api/v1/practicas/<id>/plan/` — lectura multirrol: cualquier actor que vea la práctica con `practicas_visibles_para` (§4). `200` con la lista de versiones, de la más nueva a la más antigua (vacía si no hay plan).
- `POST /api/v1/practicas/<id>/plan/` — cuerpo `{"contenido": "…"}` (exactamente ese campo, texto no vacío); solo el **estudiante** de la práctica. `201` con la versión creada: la 1, o la máxima + 1 tras una devolución.
- `POST /api/v1/planes/<id>/aprobar/` — sin cuerpo; solo el **tutor académico** con asignación activa (`hasta` nulo) en la práctica del plan. `200` con el plan «aprobado»; registra la `Validacion` «aprobado» y pasa la práctica de «asignada» a «en curso» con su historial (si ya estaba en curso no repite historial).
- `POST /api/v1/planes/<id>/devolver/` — cuerpo `{"observacion": "…"}` obligatorio (exactamente ese campo, no vacío tras recortar; un campo de más es `400`, nunca se ignora); mismo actor que aprobar. `200` con el plan «devuelto» y la observación; no crea versión ni cambia la práctica.

Las tres escrituras exigen la práctica «asignada» o «en curso». Es una guarda de la vista: el servicio solo rechaza el envío en un estado final, aprobar en una práctica suspendida fallaría con el permiso del coordinador (un `403` engañoso para el tutor) y en «en revisión final» recorrería la arista de vuelta a «en curso». Bloqueos: el envío bloquea solo la práctica y lee los planes sin bloquearlos (nunca espera por una fila de plan); aprobar y devolver bloquean el plan y después la práctica, como sus servicios. No hay ciclo de espera entre las tres escrituras.

Orden de comprobación; la primera que falla responde y un rechazo no escribe nada:

| Paso | Respuesta | `errors.code` | Cuándo |
| --- | --- | --- | --- |
| 1 | `401` | `no_autenticado` | Sin token, token inválido, o cuenta inactiva o borrada |
| 2 | `403` | `permiso_denegado` | Solo escrituras: `POST …/plan/` de quien no es estudiante; `aprobar`/`devolver` de quien no es tutor académico |
| 3 | `400` | — (`non_field_errors`) | Solo `devolver`: el cuerpo no es un objeto JSON (`[1]`, `"x"`, `7`) |
| 4 | `404` | `no_encontrado` | La práctica no existe o no es visible (`GET`), es de otro estudiante (`POST …/plan/`), o el plan no existe o no es de una práctica con asignación activa del tutor: respuesta idéntica a la inexistente |
| 5 | `400` | — (`{campo: [texto]}`) | Solo `devolver`: campo no admitido (`estado`, `version`…; cada sobrante con «Campo no admitido: la devolución solo envía «observacion».», y nada más), o si no hay sobrantes, `{"observacion": [texto]}` con la observación ausente, vacía o que no es texto |
| 6 | `409` | `practica_no_admite_plan` | La práctica no está «asignada» ni «en curso» |
| 7 | `400` | — (`{campo: [textos]}`) | Solo `POST …/plan/`: cuerpo que no es objeto (`non_field_errors`), campo no admitido (`version`, `estado`…) o `contenido` ausente, nulo o vacío |
| 8 | `409` | `plan_no_reenviable` | Solo `POST …/plan/`: la última versión está «en revisión» o «aprobado» |
| 8 | `409` | `plan_no_en_revision` | Solo `aprobar`/`devolver`: el plan ya está «aprobado» o «devuelto» |

### 5.5 Evaluación final de la práctica (C-11, RF-17, HU-11)

- **Ruta real**: `POST /api/v1/practicas/<id>/evaluacion/` está registrada en `backend/config/urls.py` y figura en el esquema `/api/v1/schema/` desde #196 (#181). Es solo escritura y requiere JWT de un tutor académico con asignación activa. Angular real la consume en «Evaluación final», desde «Pendientes de revisión». `tests/integration/test_evaluacion_final.py` verifica la ruta y el DTO con el URLConf real.
- **Campos autorizados de entrada (`RegistrarEvaluacionFinalSerializer`)**: exactamente `{"porcentaje": <decimal 0..100, máx. 2 decimales>}`. Cualquier otro campo (`resultado`, `autor`, `autor_id`, `fecha`, `practica_id`, etc.) responde `400` y nunca se ignora.
- **DTO de salida (`EvaluacionFinalSerializer`, `201`)**: `{id, practica_id, porcentaje, resultado, autor_id, fecha}`. El servidor calcula `resultado` según el Art. 339 (`aprobada` desde `70.00 %` y `no_aprobada` por debajo; `69.99 %` es `no_aprobada`) y fija `autor_id` y `fecha`.
- **Precondiciones**: la práctica debe estar «en revisión final», tener la última versión del informe final del estudiante (`InformeEstudiante`) en estado `validado` y contar con el informe externo correspondiente (`InformeFinal` del tutor de entidad en laborales, o informe del proyecto de vinculación en comunitarias según HU-11 #3 y `spec.md:610`). Mientras no exista persistencia para el informe del proyecto de vinculación (P-01 abierta), una práctica comunitaria sin ese requisito se rechaza con `409 falta_informe_externo` sin crear evaluación. Registrar la evaluación **no** cambia `Practica.estado` ni escribe `HistorialEstado` (el cierre es RF-09).

| Paso | Respuesta | `errors.code` | Cuándo |
| --- | --- | --- | --- |
| 1 | `401` | `no_autenticado` | Sin token JWT válido o cuenta inactiva (`X-Rol` se ignora) |
| 2 | `403` | `permiso_denegado` | El actor no tiene rol `tutor_academico` |
| 3 | `404` | `no_encontrado` | La práctica no existe o no tiene asignación activa (`hasta` nulo) del tutor; ambos responden igual |
| 4 | `400` | — (`{campo: [textos]}`) | Cuerpo no objeto JSON, campo no admitido, o `porcentaje` ausente, booleano, no numérico, fuera de `[0, 100]` o con más de 2 decimales |
| 5 | `409` | `practica_no_en_revision_final` | La práctica no está en estado `en_revision_final` |
| 6 | `409` | `evaluacion_ya_registrada` | La práctica ya tiene una evaluación final persistida |
| 7 | `409` | `falta_informe_externo` | Falta el informe externo (laboral) o el informe del proyecto de vinculación (comunitaria, P-01) |
| 8 | `409` | `falta_informe_estudiante` | Sin informe final del estudiante o con última versión no `validado` |

### 5.6 Informes y confirmación del tutor de entidad (RF-08, RF-16)

| Operación real | Alcance y estado |
|---|---|
| `GET/POST /api/v1/practicas/<id>/informe-final/` | El estudiante dueño presenta o reenvía su informe. La lectura devuelve la última versión a los actores con alcance sobre la práctica. |
| `POST /api/v1/informes-estudiante/<id>/validar/` y `/devolver/` | El tutor académico decide el informe visible en su cola `GET /api/v1/pendientes/` con clave `informe-<id>`. |
| `POST /api/v1/reportes/<id>/confirmacion/` | Sin cuerpo. El tutor de entidad confirma un reporte de su práctica laboral; `200` con `{id, reporte_id, tutor_entidad_id, fecha}`. Un duplicado responde `409 confirmacion_duplicada`; el estado del reporte no cambia. |
| `POST /api/v1/practicas/<id>/informe-externo/` | El tutor de entidad registra el informe externo laboral. No hay `GET`; el informe comunitario sigue pendiente de P-01. |

Para mostrar pendientes de confirmación, se leen los reportes de las prácticas visibles y se filtra por `confirmacion: null`. No se usa el `POST` para averiguar si ya estaban confirmados.

## 6. Validaciones implementadas (Ivett, #60)

```bash
curl -X PATCH -H 'X-Rol: tutor_academico' -H 'Content-Type: application/json' \
  -d '{"decision": "devuelto", "observacion": "Falta la firma"}' \
  http://127.0.0.1:8000/prototipo/api/v1/pendientes/reporte-1-8/
```

`PATCH /prototipo/api/v1/pendientes/<clave>/` — solo el rol `tutor_academico` y solo sobre documentos de sus prácticas. La `<clave>` es la de T2: `plan-<id>`, `reporte-<id>-<semana>` o `informe-<id>`.

| Campo del cuerpo | Regla |
| --- | --- |
| `decision` | Obligatorio: `aprobado` (el documento pasa a `validado`) o `devuelto` (pasa a `devuelto`) |
| `observacion` | Obligatoria solo con `devuelto`: texto no vacío de hasta 500 caracteres; con `aprobado` se ignora |

`200` devuelve el documento decidido (`clave`, `tipo`, `titulo`, `practica_id`, `estado`, `validado_por`, `validado_el`, `observacion`, …). Orden de las comprobaciones, la primera que falla responde: `404` (sin `DEBUG`) → `405` (`Allow: PATCH`) → `401` → `403` (otro rol) → `404` (clave inexistente) → `403` (documento de otro tutor) → `409` (ya no está en revisión o ya se decidió; incluye `recurso`) → `400` → `422`. Una petición rechazada nunca altera el estado.

**Persistencia de la demo.** La decisión se guarda en la cookie firmada `prototipo_validaciones` (24 h, `Path=/`, sin base de datos), compartida por el API y la pantalla T2: una decisión tomada en uno se ve en el otro, y repetirla responde `409`. No se muta el ejemplo compartido y nunca se elimina nada (RF-10). Si la cookie alcanza su límite, el API responde `500` `error_interno`. T1 oculta los pendientes ya decididos.

**Límites de la demo.** Este `PATCH` está marcado `csrf_exempt` y limitado a datos sintéticos con `DEBUG=True`; no ofrece autenticación ni protección CSRF de producción. La exención solo cubre este endpoint y las demás vistas conservan su protección. El overlay de decisiones afecta T1/T2, las horas de consulta API/E2, las pantallas del coordinador, las alertas y el cierre en el mismo navegador; no comunica decisiones a otro navegador. Se aplica a los documentos originales antes de los reenvíos de sesión, para no decidir automáticamente una versión nueva. La cookie firmada tampoco reemplaza una identidad autenticada; no usar este diseño con datos reales.

## 7. Estilo de las vistas del API

- Vistas finas: llaman a la **fachada** y traducen el resultado (o su error) al contrato JSON; sin reglas de negocio.
- Los **DTO** definen la forma exacta de cada payload; el dominio interno nunca sale crudo.
- Cada transición pasa por la **tabla de estados**: lo no listado es `409`, lo inválido es `422`, lo ajeno al rol es `403`.
- Tests `test-first`: el test del contrato se escribe antes que la vista y falla primero (RED → GREEN), igual que la suite de pantallas.

## 8. Alertas y cierre implementados (Melissa, #61)

`GET /prototipo/api/v1/alertas/` devuelve `{"count": N, "alertas": [...]}`. El filtro opcional `?tipo=rezago` limita la lista; `count` conserva el total activo del actor. Un tipo desconocido devuelve una lista vacía. Cada alerta proyecta `tipo`, `tipo_display`, `estado_badge`, `detalle`, `fecha` ISO y `practica` (`id`, `estudiante`, `tipo`, `tipo_display`, `carrera`, `url` API y `detalle_url` de pantalla). Nunca se serializa la referencia circular del dominio.

| Persona sintética | Alertas recibidas |
| --- | --- |
| Estudiante | Reportes vencidos y rezago de sus prácticas |
| Tutor académico | Reportes vencidos, revisión vencida, rezago e incumplimientos de sus tutorados |
| Coordinador | Todas las alertas de su carrera, incluidas las prácticas sintéticas adicionales |
| Tutor de entidad | Lista vacía: estos requisitos no le asignan notificaciones |

Se reutilizan los plazos configurables: reporte vencido después de 3 días naturales por defecto; revisión después de 5 días hábiles; rezago si horas validadas + en revisión quedan por debajo del mínimo configurado (80 % de las horas esperadas). Las fechas son las de la demo (`HOY`), no las del reloj real. Suspendidas, canceladas y cerradas no generan alertas. Las decisiones del tutor eliminan revisiones vencidas y actualizan horas antes de generar alertas.

`POST /prototipo/api/v1/practicas/<id>/cierre/` no requiere cuerpo. Solo el coordinador de la carrera cierra desde `en_revision_final`, con el 100 % de horas **validadas**, informe del estudiante validado, informe externo y evaluación. Para comunitaria se exige el informe del proyecto de vinculación. La respuesta `200` es el DTO de la práctica cerrada y conserva el resultado de evaluación: 69 % es «no aprobada»; 70 % es «aprobada». El historial añade autor, fecha y motivo una sola vez.

```json
{
  "error": {
    "code": "transicion_invalida",
    "message": "No se puede cerrar: falta La evaluación final registrada.",
    "recurso": "/prototipo/api/v1/practicas/7/cierre/",
    "faltante": ["La evaluación final registrada"]
  }
}
```

Un requisito pendiente, estado incorrecto o cierre repetido devuelve `409` sin cambios. `faltante` es una lista vacía cuando solo falla el estado de origen. El contrato anidado de §2 prevalece sobre el ejemplo abreviado del issue. Sin rol o rol desconocido → `401`; otro actor o carrera → `403`; inexistente → `404`; método incorrecto → `405` con `Allow: GET` o `POST`. Con `DEBUG=False` las rutas están bloqueadas.

**CSRF y estado.** El cierre exige token CSRF, igual que el envío de reportes; un rechazo del middleware CSRF usa la respuesta HTML `403` de Django. La cookie firmada `prototipo_coordinador_v2` dura 24 h y usa `Path=/`, `HttpOnly`, `SameSite=Lax` y `Secure` con HTTPS. Las pantallas migran la cookie anterior al recibirla; «Restablecer» elimina la nueva y la anterior en sus respectivos paths. Cookies vencidas o inválidas se ignoran. Si el estado excede 3500 caracteres firmados, el cierre devuelve `500 error_interno` sin publicar cookie ni éxito.

C2 consume JSON para su lista y mantiene el total en el badge y la campana. C4 presenta `error.faltante` y abre el historial tras un cierre exitoso. Las alternativas HTML usan los mismos casos de uso sin llamadas HTTP internas; un error de carga conserva la última consulta y muestra un aviso. El formulario HTML exige confirmar el cierre y mantiene los estados HTTP anteriores de las pantallas.

**Pendiente para otro issue:** persistencia compartida entre usuarios/navegadores, identidad autenticada y almacenamiento de reportes, validaciones y decisiones para el flujo estudiante → tutor → coordinador. Un reporte enviado en un navegador no aparece para un tutor en otro. También queda integrar los envíos nuevos en el catálogo revisable de T1/PATCH (los reportes reales de §5 aún no alimentan ese catálogo); este aporte solo proyecta las decisiones existentes sobre los documentos originales.

Especificación y decisiones: [specs/002-api-alertas-cierre](../specs/002-api-alertas-cierre/plan.md). Verificación: [evidencias](https://github.com/Jaimewww/sistema-practicas-preprofesionales-unl/blob/develop/evidencias/api-alertas-cierre-verificacion.md) (enlace al archivo del repositorio: `evidencias/` no se publica en el portal).

## 9. Historial y legalización implementados (Doménica, #62)

En el prototipo, el director de carrera consulta el historial y la Secretaría legaliza los anexos de cierre. Los dos endpoints del prototipo reutilizan la fachada, los DTO y el estado firmado de las pantallas; D1/D2 y S1/S2 usan los mismos casos de uso, sin llamadas HTTP internas. Ninguno de los dos amplía el acceso del director ni de la Secretaría a las rutas anteriores (§1, RF-11).

### 9.1 Historial de la práctica (RF-10, HU-09)

**API real:** `GET /api/v1/practicas/<id>/historial/` consulta el historial persistido. #175 implementó la vista; #197 la registró en `backend/config/urls.py` y verificó el contrato en `/api/v1/schema/`. En Angular real, Dirección abre **Cierres de mi carrera**, elige una práctica de la API y consulta su historial. Coordinación tiene acceso por HTTP; su pantalla aún no consume la ruta real.

- **Acceso:** JWT de una cuenta activa, rol `coordinador` o `director` y práctica dentro de su alcance. No acepta `X-Rol` ni otorga acceso a Secretaría.
- **`200 OK`:** `data` es una lista de eventos persistidos en orden de registro (`pk`), o `[]` si la práctica visible no tiene eventos. Cada evento incluye `estado_anterior` (nulo en el inicial), `estado_anterior_display` (vacío en el inicial), `estado_nuevo`, `estado_nuevo_display`, `autor` (nombre guardado), `fecha` (ISO 8601) y `motivo`.
- **Errores:** `401 no_autenticado` sin una cuenta autenticada y activa; `403 permiso_denegado` para otro rol; `404 no_encontrado` con respuesta idéntica para práctica ajena e inexistente; `405` para métodos de escritura. La consulta no modifica datos.

**Prototipo:** el ejemplo siguiente no consulta el historial persistido.

```bash
curl -H 'X-Rol: director' http://127.0.0.1:8000/prototipo/api/v1/practicas/8/historial/
```

`GET /prototipo/api/v1/practicas/<id>/historial/` responde `{"historial": [...]}`. Cada cambio de estado proyecta `estado_anterior`, `estado_anterior_display`, `estado_nuevo`, `estado_nuevo_display`, `autor`, `fecha` ISO y `motivo`; el orden es el del registro y la última entrada es el estado actual. La primera entrada no tiene estado anterior.

| Respuesta | Cuándo |
| --- | --- |
| `200` | El director o el coordinador consultan una práctica de la carrera |
| `401 sin_sesion` | Sin `X-Rol` o con una persona desconocida |
| `403 fuera_de_rol` | Otro rol (estudiante, tutores, secretaría) o una práctica de otra carrera |
| `404 recurso_inexistente` | La práctica no existe; con `DEBUG=False` también |
| `405 metodo_no_permitido` | Cualquier método distinto de `GET`; `Allow: GET` |

- **Solo lectura**: no existe ruta de escritura; el historial es inalterable (RF-10) y ni un `POST` ni un `DELETE` lo modifican.
- **Estado del navegador**: suma el historial de ejemplo y los cambios del coordinador guardados en la cookie `prototipo_coordinador_v2` (§8) del mismo cliente, así que un cierre o una suspensión hechos aquí aparecen en el historial. Otro navegador ve el historial original.
- **Pantallas**: D2 muestra la pestaña Historial con la misma proyección que el JSON y D1/D2 reconstruyen los cierres de la carrera con ese estado, de modo que un cierre hecho por el coordinador en ese navegador también aparece en sus pantallas. El director no ve la pestaña de acciones ni escribe nada.
- **Alcance**: el director consulta el historial de las prácticas de su carrera; la Secretaría no consulta historial y el coordinador conserva el acceso del #61.

### 9.2 Legalización de anexos (RF-04, HU-09)

```bash
make run
curl -s -c jar http://127.0.0.1:8000/prototipo/secretaria/anexos/802/legalizar/ -o /dev/null
TOKEN=$(awk '$6=="csrftoken"{print $7}' jar)
curl -b jar -c jar -X POST -H 'X-Rol: secretaria' -H "X-CSRFToken: $TOKEN" \
  http://127.0.0.1:8000/prototipo/api/v1/anexos/802/legalizacion/
```

`POST /prototipo/api/v1/anexos/<id>/legalizacion/` no requiere cuerpo y responde `200` con el DTO del anexo: `id`, `nombre`, `tipo`, `archivo`, `estado` (`legalizado`), `estado_display`, `legalizado_por` y `legalizado_el`.

| Respuesta | Cuándo |
| --- | --- |
| `200` | Anexo de la carrera legalizado: autor y fecha son los de la demo |
| `401 sin_sesion` | Sin `X-Rol` o con una persona desconocida |
| `403 fuera_de_rol` | Un rol distinto de `secretaria`, o un anexo de otra carrera |
| `404 recurso_inexistente` | El anexo no existe; con `DEBUG=False` también |
| `405 metodo_no_permitido` | Cualquier método distinto de `POST`; `Allow: POST` |
| `409 transicion_invalida` | El anexo ya está legalizado; incluye `recurso` |
| `500 error_interno` | El estado firmado supera 3500 caracteres |

- **Autor fijo**: el autor y la fecha se derivan de la persona sintética de la Secretaría y del día de la demo. El cuerpo de la petición se ignora: el cliente no puede atribuirse la legalización.
- **Rechazo sin efectos**: ningún error cambia el estado guardado, los contadores ni los datos de ejemplo, y tampoco publica cookie.
- **CSRF**: Django exige el token, igual que en el envío de reportes y el cierre; la exención del `PATCH` de §6 sigue siendo solo de ese endpoint. Con `Client(enforce_csrf_checks=True)` un `POST` sin token responde el `403` HTML del middleware, que se ejecuta antes de la vista; por eso, con `DEBUG=False` y sin token la respuesta es `403` y no `404`.
- **Estado simulado**: la cookie firmada `prototipo_secretaria_v2` dura 24 h y usa `Path=/`, `HttpOnly`, `SameSite=Lax` y `Secure` con HTTPS, para que el API y las pantallas compartan lo legalizado. La cookie anterior `prototipo_secretaria` (`Path=/prototipo/`) se sigue leyendo y las pantallas la migran a la nueva al recibirla: las legalizaciones previas no se descartan. Cookies vencidas o inválidas se ignoran. Si el estado excede 3500 caracteres firmados, el API responde `500 error_interno` sin publicar la cookie.
- **Pantallas**: S2 consume el mismo caso de uso; si el anexo ya está legalizado muestra el `409` con su mensaje, y S1 deja de listarlo. Un rechazo deja la lista igual. La legalización de anexos es distinta de la validación del tutor (RF-03, RF-16): aquella decide si un documento cumple, esta solo deja constancia de quién revisó el anexo de cierre y cuándo (§RF-11 de la especificación).

**Pendiente para otro issue:** persistencia compartida entre usuarios y navegadores, identidad autenticada y almacenamiento de las legalizaciones. Este aporte no agrega un botón para restablecer la cookie de la Secretaría; borrar la cookie del navegador vuelve a los datos de ejemplo.

## 10. Autenticación de la API real (#102, #79)

Método y valores: [ADR 0011](adr/0011-metodo-de-autenticacion-de-la-api.md) (aceptada). Las rutas de autenticación son las únicas públicas de la API real, junto con `/health/` (RNF-01); todo lo demás exige `Authorization: Bearer <access>`.

| Ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `POST /api/v1/auth/token/` | `{email, password}`; si el cuerpo incluye `username`, responde `400` sin emitir tokens | `200`, `data`: `{access, refresh}` |
| `POST /api/v1/auth/token/refresh/` | `{refresh}` | `200`, `data`: `{access, refresh}`; el `refresh` enviado queda inválido (rotación) |
| `POST /api/v1/auth/logout/` | `{refresh}` + `Authorization: Bearer <access>` | `200`, `data: null`; el `refresh` queda revocado |

| HTTP | `errors.code` | Cuándo |
| --- | --- | --- |
| `400` | — (`{refresh: [texto]}`) | Logout con `refresh` ausente, inválido, ya revocado o de otra cuenta (no revoca nada) |
| `401` | `no_autenticado` | Credenciales incorrectas, token ausente, alterado, vencido, revocado, de una cuenta inactiva o borrada, o un refresh reusado. El cuerpo no distingue la causa |
| `429` | `demasiadas_solicitudes` | Sexto intento en un minuto en `/auth/token/` (cuentan los intentos correctos y los fallidos); cabecera `Retry-After` |

- **Vida de los tokens**: access de 15 minutos; refresh de 30 con rotación y lista de bloqueo (`token_blacklist`). Cada renovación entrega un refresh nuevo y bloquea el anterior, así que 30 minutos sin renovar cierran la sesión (RNF-03).
- **Logout** revoca el refresh entregado, no las demás sesiones de la cuenta. El access ya emitido vale hasta vencer (≤ 15 minutos).
- **Schema y Swagger** (`/api/v1/schema/`, `/api/v1/docs/`): anónimos solo con `DEBUG` encendido; con `DEBUG` apagado responden `401` sin token.
- **`X-Rol` no autentica** en la API real; el demo que lo usa vive en `/prototipo/api/v1/` (§6, §8, §9).
- **Tope de intentos**: contador en la cache por defecto del proceso (`LocMemCache`); con varios procesos el tope es por proceso (ver el ADR).

```bash
curl -s -X POST -H 'Content-Type: application/json' \
  -d '{"email": "estudiante1@example.com", "password": "..."}' \
  http://127.0.0.1:8000/api/v1/auth/token/
curl -s -X POST -H 'Authorization: Bearer <access>' -H 'Content-Type: application/json' \
  -d '{"refresh": "<refresh>"}' http://127.0.0.1:8000/api/v1/auth/logout/
```

### 10.1 Perfil del usuario autenticado (S7)

`GET /api/v1/me/` — sin cuerpo y sin id en la ruta: cada actor lee solo su propio perfil, el de la fila guardada y activa releída por `pk` (el objeto del llamador no decide). Cualquiera de los seis roles puede llamarla; el front la usa tras el login para armar el menú por rol.

`200` con `data` = `{id, nombre, email, rol, carrera}`: `rol` es uno de los seis slugs de `Usuario.Rol` y `carrera` el id de la FK (`null` para estudiante y tutor de entidad, que no la exigen). La lista es cerrada: nunca salen `password`, `is_staff`, `is_superuser`, `is_active`, `groups`, `user_permissions` ni `last_login`.

| Respuesta | `errors.code` | Cuándo |
| --- | --- | --- |
| `200` + el perfil | — | Token válido de una cuenta activa |
| `401` | `no_autenticado` | Sin token, token inválido o vencido, o cuenta inactiva o borrada; el cuerpo no distingue la causa |
| `405` | `method_not_allowed` | Cualquier método distinto de `GET` (`Allow: GET, HEAD, OPTIONS`) |

### 10.2 Sesión persistente del navegador (S2)

Rutas **aditivas** para el frontend. Los clientes que usan JWT con `Authorization: Bearer` y refresh en el cuerpo (§10) no cambian.

| Ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `POST /api/v1/auth/session/` | `{email, password}` | `200`, `data`: `{access}`; el refresh viaja en la cookie `ppp_refresh` |
| `POST /api/v1/auth/session/refresh/` | — (solo cookie) | `200`, `data`: `{access}`; la cookie se rota y el refresh anterior queda revocado |
| `POST /api/v1/auth/session/logout/` | — (solo cookie) | `200`, `data: null`; revoca el refresh de la cookie y la borra (idempotente) |

Controles y límites:

- La cookie `ppp_refresh` es `HttpOnly`, `SameSite=Lax`, host-only (sin `Domain`), con `Path=/api/v1/auth/session/` y `Secure` salvo `DEBUG` local por loopback HTTP; dura 30 min (política de refresh de §10). El refresh nunca viaja en el cuerpo ni se guarda en JavaScript.
- Las tres rutas exigen `Origin` exacto (`CORS_ALLOWED_ORIGINS` o el propio origen de la petición) y la cabecera `X-PPP-Session: 1`; sin ambos responden `403` sin consumir credenciales, rotar ni escribir la cookie. El navegador las llama con credenciales (`withCredentials`); CORS habilita `Access-Control-Allow-Credentials` y `X-PPP-Session` solo en estas rutas, sin encender credenciales globales.
- Una renovación rechazada no borra la cookie: otra respuesta pudo rotarla. El logout revoca y limpia siempre, aunque se repita o la cookie ya no valga.
- Al recargar, el frontend restaura una sola vez con la cookie y consulta `GET /me/` antes de aplicar el guard de rol; una sesión válida conserva la URL y su query, y sin cookie válida va a `/login`. No hay sincronización entre pestañas ni soporte cross-site.
