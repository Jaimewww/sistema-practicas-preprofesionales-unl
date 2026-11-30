# Boceto P-01: informe externo de la práctica comunitaria

**Estado:** boceto para decidir, no una decisión. Insumo de la pregunta abierta **P-01** de [`spec.md`](../specs/001-seguimiento-practicas/spec.md) (línea 654), que deciden «docente y coordinación de vinculación». Refs #184.

## La pregunta

> ¿Quién registra el informe del proyecto de vinculación en la práctica comunitaria? (afecta RF-08, RF-09 y C-13)

Respuesta provisional del spec: *el cierre de prácticas comunitarias se prueba con el informe cargado como dato de prueba.*

## Qué hay hoy en el código (verificado)

| Hecho | Dónde |
| --- | --- |
| La práctica comunitaria no tiene tutor de entidad (Art. 337) | `spec.md:373`; `backend/apps/practicas/models.py:27` |
| La evaluación usa «el informe del proyecto de vinculación» en comunitarias y el del tutor de la entidad en laborales | `spec.md:610` (aclaración) |
| `InformeFinal.tutor_entidad` es una FK **obligatoria** a un usuario con rol `tutor_entidad`, con `PROTECT` | `backend/apps/actividades/models.py:371` |
| `POST /api/v1/practicas/<id>/informe-externo/` solo lo escribe el tutor de entidad de una práctica **laboral** propia | `actividades/services.py` (`_exigir_tutor_entidad`) |
| La ruta `informe-externo/` **solo define `post`**: no existe un `GET` | `backend/apps/practicas/api.py:433` (`InformeExternoView`); `config/urls.py:113` |
| `registrar_evaluacion_final` exige que exista un `InformeFinal` en **ambos** tipos; en comunitarias lo rechaza con 409 `falta_informe_externo` («falta el informe del proyecto de vinculación») porque no hay dónde guardarlo | `actividades/services.py` (~690 a 700); `actividades/api.py:356`; prueba: `tests/integration/test_evaluacion_final.py:206` |
| `Practica` ya guarda el nombre del proyecto en `proyecto_vinculacion` (obligatorio en comunitarias) | `practicas/models.py:163` |
| El guard de cierre (RF-09) todavía vive en el demo | `docs/trazabilidad.md`, fila RF-09 |

> **Corrección al issue #184:** su punto de partida dice que `GET /api/v1/practicas/<id>/informe-externo/` está publicado. No lo está; hoy solo existe el `POST`.

## Por qué no reutilizar `InformeFinal.tutor_entidad`

La FK exige un usuario con rol `tutor_entidad`, y una práctica comunitaria no tiene ninguno. Poner ahí a otra persona (el coordinador, el tutor académico) obligaría a relajar `limit_choices_to`, mezclaría dos informes distintos bajo un mismo autor y haría que «tutor de entidad» dejara de significar eso. El informe comunitario necesita su propio autor.

## Qué hay que decidir

### 1. Actor (quién lo registra)

Roles que existen hoy: estudiante, tutor académico, tutor de entidad, coordinador, director, secretaría.

| Opción | A favor | En contra |
| --- | --- | --- |
| **Tutor académico** (el docente del proyecto) | Ya tiene la asignación vigente a la práctica y ya revisa el informe del estudiante y evalúa. | Concentra en una persona el registro y la evaluación del mismo cierre. |
| **Coordinador de la carrera** | Ya existe como actor del cierre (RF-09) y tiene alcance por carrera. | El spec habla de «coordinación de **vinculación**», que puede no ser la misma persona. |
| **Rol nuevo** (coordinación de vinculación) | Es lo que más se parece a lo que dice el spec. | Exige migración de roles, permisos, menú y pantallas: es la opción más cara y de mayor riesgo. |

Hace falta que quien decide confirme cuál de las tres es la correcta; el boceto no la elige.

### 2. Datos

Espejo de `InformeFinal`, sin la restricción de rol:

| Campo | Regla |
| --- | --- |
| `practica` | Obligatorio; una sola por práctica; solo prácticas comunitarias. |
| `autor` | Usuario que lo registra (según el actor elegido). Lo fija el servidor desde el token. |
| `contenido` o `archivo` | Exactamente uno; PDF de hasta 5 MB (ADR 0005). |
| `fecha` | La asigna la base. |

El nombre del proyecto no se repite: ya está en `Practica.proyecto_vinculacion`.

### 3. Endpoint (propuesta; el nombre no existe todavía)

| Método | Ruta | Respuesta |
| --- | --- | --- |
| `POST` | `/api/v1/practicas/<id>/informe-proyecto-vinculacion/` | 201 con `{id, practica_id, autor_id, contenido, archivo, fecha}` |
| `GET` | `/api/v1/practicas/<id>/informe-proyecto-vinculacion/` | 200 con lo mismo, o 404 si todavía no hay. **Quién lo puede leer y con qué alcance está por decidir (ver abajo).** |

Errores esperados del `POST`, con el mismo envelope de la API: 400 (ni contenido ni archivo, o ambos), 401, 403 (actor ajeno o práctica laboral), 404, 409 `informe_duplicado`.

#### Por decidir para la lectura (`GET`)

La propuesta del `GET` **no implica que todos los roles puedan leer el informe**. Antes de implementarlo hay que decidir:

1. **Qué roles pueden leerlo.** Por ejemplo: solo quien lo registra, el tutor académico de la práctica, el coordinador y el director de la carrera. Cada rol que se agregue amplía quién ve un documento del proyecto.
2. **Con qué alcance.** Por práctica asignada, por carrera, o por otra regla. Tiene que ser coherente con el alcance que ya usa el resto de la API para cada rol.
3. **Cómo responde la API si la práctica está fuera de alcance.** La convención de otras lecturas es responder 404 tanto si la práctica no existe como si queda fuera del alcance (`backend/apps/practicas/api.py:107`, `GET /practicas/<id>/`). Si se sigue, un 404 no distingue «todavía no hay informe» de «no hay acceso»; si se quiere distinguirlos, hay que decidir qué código usa cada caso sin revelar la existencia de prácticas ajenas.

Mientras no se decida, el boceto solo fija que el `GET` existe, no quién puede usarlo.

### 4. Efecto en lo que ya existe

- `registrar_evaluacion_final` pasaría a comprobar el informe que corresponde al **tipo** de la práctica: `InformeFinal` en laborales y el nuevo en comunitarias. Hoy comprueba `InformeFinal` en ambas.
- El guard de cierre (RF-09), cuando se lleve a producción, usaría la misma regla.
- Registrar este informe no cambiaría el estado de la práctica ni escribiría historial, igual que el informe externo laboral.
- La ruta nueva requiere registrarla en `config/urls.py`, que el issue #184 deja fuera de su alcance. Esa integración corresponde al corte que implemente P-01.

## Fuera de este boceto

No se propone cambiar el informe laboral, ni el informe final del estudiante (RF-16), ni la evaluación (RF-17). Tampoco se implementa nada: es un insumo para la decisión.
