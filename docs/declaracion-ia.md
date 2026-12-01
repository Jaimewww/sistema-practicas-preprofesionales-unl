# Declaración de uso de IA — APE-001

Cada integrante declara cómo usó herramientas de IA en este trabajo. La declaración es individual y va firmada con fecha. Completá la plantilla correspondiente según corresponda; si no usaste IA, indicá "No usé herramientas de IA".

## Guía para completar

- **Herramienta**: nombre y versión, por ejemplo "GitHub Copilot", "ChatGPT", "Pi (asistente de desarrollo)", etc.
- **Actividad**: para qué se usó (redacción de documentos, revisión de código, generación de pruebas, corrección ortográfica, etc.).
- **Alcance**: qué parte del trabajo hizo la herramienta y qué parte revisó y decidió el humano.
- **Revisión**: cómo se verificó el resultado (lectura crítica, revisión por otra persona, ejecución de pruebas).
- **Firma**: nombre, fecha y (si aplica) mail institucional.

---

## Integrante: Alejandro Padilla

**Fecha**: 11/10/2026

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Claude (Anthropic), mediante un asistente de desarrollo en terminal | Sesión de clarify sobre `spec.md` | La IA detectó las ambigüedades del spec y propuso cinco preguntas con opciones y una recomendación. Elegí la respuesta de cada pregunta; la IA aplicó esas respuestas en las secciones del spec. | Lectura del spec resultante y revisión del equipo en el PR #3. |
| Claude (Anthropic), mediante un asistente de desarrollo en terminal | Borrador de `tasks.md` | La IA redactó el desglose de tareas a partir de `spec.md`, `plan.md`, `data-model.md` y la constitución. Revisé que cada tarea se trace a una historia y a una ruta del plan. | Revisión estructural (IDs, cobertura de historias) y revisión del equipo en el PR #13 antes del merge. |
| Claude (Anthropic), mediante un asistente de desarrollo en terminal | Bibliografía y esta declaración | La IA reunió las fuentes que citan los documentos del repositorio y redactó el borrador; confirmé las fuentes y el texto. | Lectura crítica antes de abrir el PR. |
| Claude (Anthropic), mediante un asistente de desarrollo en terminal | Actualización de `spec.md` con el reglamento y `docs/guia-requisitos.md` (y su PDF) | Aporté el compendio del reglamento; la IA lo comparó con el spec, redactó los requisitos nuevos (RF-14 a RF-19) y la guía con el porqué de cada requisito, y generó el PDF. Revisé y aprobé el resultado. | Lectura del PDF de la guía y del diff del spec antes de abrir el PR. |
| Claude (Anthropic), mediante un asistente de desarrollo en terminal | ACD 2: requisitos no funcionales, revisión de calidad, casos de uso (`spec.md` v0.3.0) y documento de la entrega | La IA redactó los borradores a partir de las decisiones y observaciones del equipo, y capturó la solicitud HTTP real a `/health/`; cada integrante revisa su sección individual. | Revisión del diff del spec y lectura del PDF antes de abrir el PR. |

Actualización 03/11/2026 — Sumativa 1 (issues #81 a #86, plan #87):

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Claude Code (Anthropic) y Pi (asistente de desarrollo en terminal, con el perfil «el Gentleman») | Docker y compose con PostgreSQL (#81, PR #88) y CI en GitHub Actions (#82, PR #89) | La IA redactó el `Dockerfile`, el compose, el entrypoint, el workflow, la configuración de `ruff` y la sección del README, y eliminó dos pruebas duplicadas que se tapaban entre sí (F811). Yo definí el contrato de variables de entorno y los pasos del workflow. | `docker compose up` con `/health/` en 200, entrypoint con espera de base y `migrate`, 231 pruebas en el contenedor como usuario 1000, `ruff` sin errores y cobertura local de 98 %. |
| Claude Code (Anthropic) y Pi (el Gentleman); subagentes de escritura | Modelado BPMN (#83, PR #90) | La IA redactó el análisis de los siete elementos y el diagrama BPMN 2.0.2 con su disposición gráfica, y lo exportó a SVG y PNG. Yo fijé el proceso a modelar y la convención de nombres. | Validación del XML (bien formado, referencias y elementos de diagrama completos), 28 tareas con verbo en infinitivo y render con puppeteer en Docker. |
| Claude Code (Anthropic) y Pi (el Gentleman); subagentes de escritura | C4, ADR y modelo de amenazas (#84, PR #91, #92 y #93) | La IA redactó el DSL de Structurizr, el UML de código, los 15 ADR y el análisis STRIDE y OWASP Top 10, a partir del código y los documentos del repositorio. Yo decidí qué elementos son reales y cuáles se marcan como planificados. | Validación del DSL con la imagen `structurizr/structurizr`, render de los SVG y contraste de las clases con `backend/apps/prototipo`. La imagen `structurizr/cli` está deprecada y no valida nada, por eso no se usó. |
| Claude Code (Anthropic) y Pi (el Gentleman); subagente de escritura | Portal Quarto, matriz de trazabilidad, `tasks.md` y workflow de GitHub Pages (#85) | La IA escribió `_quarto.yml`, las páginas del portal, la matriz RF → código → prueba y `docs.yml`, y dejó `tasks.md` con solo T001 y T005 marcadas, porque el resto no existe en código. Yo definí los criterios (no afirmar DRF, PostgreSQL ni autenticación como hechos) y las superficies de edición. | Comprobación de que cada nombre de prueba de la matriz existe en el código y `quarto render` en Docker. La publicación en Pages la habilita Jaime. |
| Claude Code (Anthropic) y Pi (el Gentleman) | Observabilidad mínima (#86) | La IA escribió el middleware, el logging, la comprobación de base en `/health/` y sus pruebas. Yo definí el contrato (`X-Request-ID`, errores 500 sin datos sensibles y 503 si la base no responde). | Suite completa en verde y `ruff`. El PR aún no se abrió. |

La versión del modelo no la declaran las herramientas en este registro, así que no se infiere. Los PRs #88 a #93 están en borrador: la revisión humana de Jaime y la prueba cruzada siguen pendientes, y esta nota no declara que ya ocurrieron.

Actualización 08/11/2026 — APE 002 (refinamiento de `spec.md` a v0.4.0): Pi (asistente de desarrollo en terminal, con el perfil «el Gentleman», sobre Claude de Anthropic) auditó el `spec.md` v0.3.0 contra la guía de la APE 002 y redactó los cambios: objetivo del incremento de la Unidad 1, necesidades N-01 a N-06, HU-14, HU-15 y RF-20, criterios de error y validación, RNF-01, RNF-02 y RNF-09 reescritos, contratos preliminares C-01 a C-19 a partir de las operaciones existentes en `docs/api.md` y `docs/trazabilidad.md`, matriz de trazabilidad y preguntas pendientes P-01 a P-08. La sesión de clarificación del 2026-11-08 registra decisiones del equipo que aún deben validarse con el docente; no declara que el docente ya las aprobó. Revisión humana: lectura del diff del spec antes de abrir el PR. La versión del modelo no se infiere.

Actualización 25/11/2026 — APE-006 (esqueleto del frontend): Pi (asistente de desarrollo en terminal, con el perfil «el Gentleman», sobre Claude de Anthropic) generó el proyecto Astro con islas React en `frontend/`, los tipos del envelope (ADR 0012), del reporte y de la práctica a partir de los serializers, el cliente `pedir()`, los mocks y los stubs de cada integrante. Yo decidí la feature (F-002), el reparto entre los cinco integrantes y el uso de mocks para trabajar en paralelo. Revisión: `astro check` sin errores, `astro build` con las tres páginas y contraste de los códigos `semana_duplicada` y `practica_no_en_curso` con `backend/apps/reportes/api.py`. La revisión del equipo ocurre en el PR. La versión del modelo no se infiere.

Actualización 25/11/2026 — APE-006 (migración del frontend a Angular): el equipo decidió usar Angular, la tecnología que pide la guía de la APE-006. Pi reemplazó el proyecto Astro por Angular 22 en `frontend/`: conservó los contratos (envelope, `ApiError`, `EstadoUi`, tipos del reporte y de la práctica) y los escenarios del mock; pasó `pedir()` a `ApiClient` sobre `HttpClient` con dos interceptores (Bearer y conversión de errores a `ApiError`); convirtió los servicios en clases abstractas inyectables (mock o real según `environment.useMock`) y escribió los tests con Vitest y `HttpTestingController`. Yo decidí el cambio de tecnología y mantener el mismo reparto. Revisión: `ng build` sin errores, las dos configuraciones (mock y real) y 10 tests en verde. La versión del modelo no se infiere.

Actualización 25/11/2026 — APE-006 (servicio real de reportes, F-002): Pi implementó `ReportesHttp.crear` y `ReportesHttp.horas` sobre `ApiClient`, escribió primero su test con `HttpTestingController` (falló antes de la implementación y pasa después) y alineó los textos del mock con los del backend. Yo contrasté el servicio con el OpenAPI generado (`manage.py spectacular`) y con el backend real levantado en local: 201, 409 `semana_duplicada`, 400 por ayudantía y por campo no admitido, 404 y 401. La versión del modelo no se infiere.

Actualización 27/11/2026 — C-03, issue #157 (PRs #172, #173 y #174): Pi (asistente de desarrollo en terminal, con el perfil «el Gentleman», sobre Claude de Anthropic) implementó las evidencias PDF versionadas de los reportes semanales en `backend/apps/reportes/`: modelo y migración, alta multipart, reenvío con PDFs nuevos, lista, detalle ampliado, descarga autenticada con alcance por práctica, OpenAPI y sus pruebas, escribiendo primero cada test. Un verificador independiente y la revisión por lentes revisaron cada PR, y Pi corrigió lo que encontraron (archivo parcial ante un fallo de escritura y cierre de la conexión en las pruebas con PostgreSQL). Yo decidí el alcance a partir del issue, entregarlo en tres PRs encadenados, registrar la ruta de descarga en un commit aparte y dejar el tope de PDFs por envío a quien revise. Corrí la suite con `make test` en local y comprobé la CI de los tres PRs. La revisión de Jaime y la prueba cruzada siguen pendientes.

Actualización 30/11/2026 — issue #183, PR 1 (adaptador HTTP de los reportes del estudiante): Pi (asistente de desarrollo en terminal, con el perfil «el Gentleman», sobre Claude de Anthropic) analizó el issue contra `develop` y el contrato del backend, propuso el plan en tres PR, implementó `ReportesEstudianteHttp` (lista, detalle, creación multipart con actividades y PDF, reenvío, horas y descarga de evidencias como blob autenticado) y movió la descarga del tutor a `core/api/descarga.ts` para compartir el control de origen del Bearer. Escribió primero las pruebas con `HttpTestingController` (fallaron antes de la implementación y pasan después). Yo definí el alcance (el rol estudiante completo, según el reparto por rol de los issues #181 a #185), consulté a Jaime por el volumen `8ee8295` y autoricé cada paso. La verificación fue `npm test` (461 pruebas), `ng build` y `ng build --configuration real`, más una verificación y una revisión automática independientes; no se probó aún contra el backend en ejecución, porque las pantallas llegan en el PR siguiente.

**Firma**: Alejandro Padilla

---

## Integrante: Jaime Landázuri

**Fecha**: 12/10/2026

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Pi (asistente de desarrollo en terminal) | Coordinación de la integración GitFlow: PRs, releases v0.1.0–v0.4.0, tags y merge-backs | La IA ejecutó merges, resolvió conflictos (incluido el del PR #15) y mantuvo la secuencia de releases; yo definí el plan de integración y autoricé cada paso. | Verificación post-merge: árboles `main` == `develop`, tags presentes y ramas limpias. |
| Pi (asistente de desarrollo en terminal) | Conversión de `plan.md`/`research.md`/`data-model.md` al formato Spec Kit y redacción de la constitución v1.0 | La IA redactó los documentos siguiendo las plantillas de Spec Kit; yo revisé el contenido y el equipo lo validó en los PRs #7 y #10. | Revisión estructural (paridad con las plantillas) y revisión del equipo antes del merge. |
| Pi (asistente de desarrollo en terminal) | Esqueleto del backend (Django) con endpoint `/health`, README de instalación/ejecución y `quickstart.md` | La IA escribió el código y los tests en modo test-first (404 → 200); yo corrí la suite y la prueba cruzada desde cero. | `manage.py test` del backend y corrida desde cero con `curl /health/`. |
| Pi (asistente de desarrollo en terminal) | Cierre de los tres temas abiertos de la fase 0 (frontend, alertas y escala) | La IA propuso las opciones con recomendaciones; yo decidí junto con el equipo las tres soluciones y la IA documentó las decisiones en `research.md` y `plan.md`. | Revisión del diff del PR #16 y cero `[NEEDS CLARIFICATION]` restantes. |
| NotebookLM | Análisis de los actores con el reglamento de la UNL (ACD 2, semana 2) | Cargué el reglamento como fuente y consulté las funciones de cada actor; el equipo discutió cada actor y decidió los cambios en los requisitos. | Contraste de cada respuesta con el artículo citado del reglamento. |

Actualización 24/10/2026 — issues #63 (API base, PR #65) e #55 (prototipo N1/N2): Pi (asistente de desarrollo en terminal) implementó ambos aportes bajo mi dirección: el contrato del API v1, DTO y fachada con consultas de práctica/horas por persona sintética (PR #65, mergeado) y las pantallas del catálogo de entidades y convenios (PR de #55). El alcance y las decisiones (monolito modular, DTO, Facade, demo solo en DEBUG sin autenticación) los definí yo y corresponden a `docs/arquitectura.md` y `docs/api.md`. Verificación: suites Django completas y verificación técnica independiente de seguridad; la prueba visual en navegador no se ejecutó por falta de runner. Prueba cruzada humana: pendiente.

Actualización 12/11/2026 — Sumativa 1 (incremento del backend, issues #76 a #80, PRs apilados #98/#100/#101/#102/#103 mergeados = los 5 en Cecil de orden):

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Pi (asistente de desarrollo en terminal, perfil «el Gentleman», suba en modelo de la sesión; la versión no la declaran las herramientas) y subagentes (writer/verify especializados) | Incremento del backend: modelos y servicios T016/T022/T024/T017/T019, contrato universal + OpenAPI (#77), flujo de reportes (#78), JWT y permisos por rol/objeto (#79), pytest+cobertura (#80) | La IA dirigió el desarrollo con lectura primero de las especificaciones; cada unidad se implementó RED-first con suites verdes (459 → 462 tests, pérdida de cobertura ~98 %), sondeos de seguridad de un verificador independiente y correcciones que la IA no tomó por sí (opciones presentadas al humano). Yo definí el alcance de cada issue, tomé las decisiones de producto (vínculo del tutor de entidad, retiro del demo sombreado, JWT real con el demo X-Rol provisional pendiente del ADR #84) y revisé/elegí las opciones de desbloqueo. | Suite completa de pytest en verde por cada unidad, makemigrations/check limpios, evaluación independiente de seguridad por unidad (4 verificados; un bloqueador F1 real — refresh con usuario borrado — corregido y pinado), `ruff` y makemigrations en superficies propias. Merges y revisión final por el compañero AlejandroTatum. |
Registro de integración — issue #62: por solicitud de Jaime, Pi implementó el API de historial y legalización asignado al orden 4, incluida la ampliación explícitamente autorizada de permisos para Director y Secretaría. Un subagente escribió el código, tests y documentación; otro realizó la verificación técnica independiente de seguridad, y el asistente de integración revisó el diff y corrigió dos afirmaciones de documentación. La implementación base está en `0a729dc`. Se verificaron 37 tests focalizados y 231 tests completos, además de `manage.py check`; no hubo prueba visual ni prueba cruzada humana. La evaluación nativa no estuvo disponible por falta del binario y el diagnóstico LSP fue parcial. Este registro no atribuye a Doménica esta implementación ni una revisión, aprobación o firma personal.

Registro de integración, issue #183: Pi recuperó la implementación local de la ficha ampliada del estudiante, comprobó su compatibilidad con `develop` y documentó el contrato a pedido de Jaime. La revisión humana del cambio queda pendiente; este registro no atribuye una firma nueva.

Registro de integración — login Angular: Pi implementó la pantalla de acceso independiente, la navegación por rol a partir de `/me/` y el fondo difuminado con la foto del campus aportada por Jaime. Se verificaron la suite Angular, el build y el contrato de `/me/`; un verificador independiente probó el enrutamiento y el ciclo de vida de la sesión con HTTP de prueba. La autenticación desde un navegador contra Docker no se verificó en esta intervención.

Registro de integración, issue #184: Pi implementó y probó la lectura de la confirmación del tutor de entidad en el listado y el detalle de reportes, por solicitud de Jaime. También actualizó la documentación del contrato. La revisión humana de este cambio queda pendiente; este registro no extiende la firma anterior al cambio.

Registro de integración, issue #185: Pi contrastó el código y el OpenAPI de `develop` con la documentación, actualizó las matrices de API y trazabilidad y delimitó las brechas de RF-12 y RF-13. El corte es solo documental. La revisión humana del cambio queda pendiente; este registro no atribuye una firma nueva.

**Firma**: Jaime Landázuri

---

## Integrante: Melissa Contento

**Fecha**: 10/10/2026

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| OpenCode (asistente de desarrollo en terminal) | Inicialización del entorno Spec Kit (`.specify/`, `.opencode/` y la carpeta `specs/`) | La IA generó el scaffolding del entorno y probó los comandos de Spec Kit; yo revisé la estructura, validé los documentos de la especificación y decidí qué quedaba versionado en el repositorio. | Revisión de la estructura del repositorio y del contenido de los documentos en el PR #2 antes del merge. |

Actualización 21/10/2026 — issue #53: Codex completó el prototipo de Coordinador/DVS a partir del avance local, corrigió datos y navegación, agregó pruebas y documentación y ejecutó verificaciones Django/Chrome. Se guardaron capturas en `evidencias/`. La revisión humana y aprobación del PR están pendientes; esta nota no declara una revisión realizada por la integrante.

Actualización 24/10/2026 — issue #61: la integrante aprobó el plan de implementación y autorizó publicar un comentario con el trabajo pendiente para otro issue. Codex escribió primero la especificación y los tests de contrato, verificó RED (rutas 404 y estado de pantallas sin actualizar), implementó la fachada común, DTO de alertas, cierre con guard, cookie compatible e integración C2/C4/campana. Ejecutó las pruebas Django y el recorrido del navegador con capturas en `evidencias/api-alertas-cierre/`. Los resultados finales se registran en `evidencias/api-alertas-cierre-verificacion.md`. La revisión humana, prueba cruzada y aprobación del PR siguen pendientes; esta nota no declara que ya ocurrieron.

### Actualización 09/11/2026 — evidencia individual (#110)

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Codex (OpenAI, asistente de desarrollo) | Revisión del issue #110, actualización de evidencias y preparación documental en commits separados | La IA consultó el issue y los PR #66/#72, contrastó el guard y las alertas con el código y redactó la actualización de contribuciones, un borrador de reflexión y este registro. La integrante solicitó implementar el plan, eligió conservar el nombre Melissa Contento e indicó que su revisión personal todavía estaba pendiente. | Codex comprobó estados y SHAs de merge, referencias locales y el diff documental. El recorrido explicado por el asistente no equivale a una revisión personal o prueba cruzada de la integrante. |

**Estado de integración comprobado por Codex:** [PR #66](https://github.com/Jaimewww/sistema-practicas-preprofesionales-unl/pull/66) fusionado el 22/10/2026 (UTC), merge `0418c642`; [PR #72](https://github.com/Jaimewww/sistema-practicas-preprofesionales-unl/pull/72) fusionado el 04/11/2026 (UTC), merge `8f8514fd`. Las menciones de merge pendiente de las notas anteriores describen el estado en sus fechas originales.

Las verificaciones de implementación de #53 y #61 siguen atribuidas a Codex según sus registros históricos. Esta actualización no declara una nueva ejecución de la suite Django ni una revisión humana de esos aportes. El borrador de reflexión y la confirmación de capacidad técnica de `contribuciones.md` quedan pendientes de las respuestas y validación de Melissa.

**Firma de esta actualización:** pendiente de validación personal de Melissa Contento. La firma histórica siguiente se conserva y no se extiende a esta actualización.

### Actualización 29/11/2026 — Backend RF-17 / C-11 (issue #155, PR #176)

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Antigravity (Google DeepMind, asistente de desarrollo) | Implementación de la evaluación final real en backend (`EvaluacionFinal`, migración `0007`, servicio, DTOs, vista con OpenAPI, pruebas y documentación) | La IA revisó el issue #155, `spec.md`, `data-model.md` y el backend existente, propuso el plan e implementó el modelo, migración, servicio `registrar_evaluacion_final`, serializers, `EvaluacionFinalView`, 29 pruebas y la documentación de `docs/api.md` y `apps/actividades/README.md`. Yo definí las decisiones de negocio (exigir informe externo solo en prácticas laborales y exigir informe final del estudiante validado), confirmé el límite de no tocar `backend/config/urls.py` ni `backend/apps/practicas/api.py`, solicité commits atómicos excluyendo `entregables/` y pedí verificar y aplicar rebase sobre `origin/develop` actualizado antes de abrir el PR. | `manage.py check` sin observaciones, `makemigrations --check` limpio, prueba de migración ida y vuelta (`0007 → 0006 → 0007`) y 29 pruebas nuevas (unitarias, integración HTTP y OpenAPI) en verde. La revisión de Jaime, el cableado en `backend/config/urls.py` y la prueba cruzada quedan pendientes en el PR #176. |

**Firma**: Melissa Contento

---

## Integrante: Ivett Zaragocín

**Fecha**: 11/10/2026

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Claude (Anthropic), mediante un asistente de desarrollo en terminal | Redacción de `spec.md` | El contenido de la especificación (problema, actores, historias de usuario, alcance y criterios de éxito) lo definí yo; la IA solo me ayudó a mejorar la redacción y la claridad de algunos textos. | Lectura crítica de cada cambio sugerido y revisión del equipo en el PR #1. |

Actualización 24/10/2026 — issue #60 / PR #69: según los commits y el código del PR #69, Claude Code (Anthropic), como asistente de desarrollo en terminal, implementó el `PATCH /api/v1/pendientes/<clave>/` de esta entrega: el módulo `validaciones.py` con la cookie firmada de 24 h por navegador, el decorador de escritura del API, la integración con las pantallas T2 y T1, 31 tests nuevos y la actualización de `docs/api.md`. La versión del modelo no se declara en el PR, así que no se infiere. El resumen del PR #69, según el contexto de integración, menciona además una revisión automática de cuatro lentes; no consta una revisión humana del cambio. La verificación del 24/10/2026 la ejecutó el asistente de integración —no la integrante— sobre la rama del PR: `manage.py test` completo (153 tests, OK) y `manage.py check` sin observaciones, además de corregir dos expectativas de alcance del coordinador que ya fallaban en `develop` desde el PR #66. `mypy` no está disponible en el entorno y no hubo prueba cruzada humana. Esta nota no declara revisión humana, aprobación del PR ni firma de la integrante.

Actualización 09/11/2026 — issue #110: la actualización de mi fila en `docs/contribuciones.md` y de esta sección la redactó un asistente de desarrollo en terminal a partir del historial del repositorio y del issue #110; yo revisé que los PRs y commits citados existan y que la reflexión refleje mi aporte. Declaro además que puedo explicar técnicamente lo declarado en mi fila.

Actualización 25/11/2026 — APE-006, estilos base del frontend (pieza asignada a Melissa, que realicé yo): Claude Code (Anthropic), como asistente de desarrollo en terminal, me ayudó a traducir la propuesta visual de las pantallas del estudiante en variables y clases CSS (`frontend/src/styles.css`) y a copiar la propuesta a `docs/diseno/`. Las pantallas de la propuesta las definí yo con la IA en sesiones previas; yo decidí el estilo, revisé que los colores y las clases correspondan a esas pantallas, y verifiqué que `npm run build` pasa.

Actualización 26/11/2026 — APE-006, pantalla E4 «registrar horas» (pieza asignada a Melissa, que realicé yo): Claude Code (Anthropic), como asistente de desarrollo en terminal, implementó el formulario reactivo, la confirmación del 201, la carga de horas acumuladas y sus pruebas en `frontend/src/app/features/reportes/`. Yo definí lo que debía hacer la pantalla a partir de la guía de la APE-006, revisé que el componente solo use `ReportesApi` y `EstadoUi` (sin conocer el mock ni el servicio real) y ejecuté `npm test` y `npm run build`.

Actualización 26/11/2026 — APE-006, aspecto de la app: Claude Code (Anthropic) construyó el shell de la aplicación (barra lateral, barra superior, banner y pie) y aplicó a la pantalla E4 los componentes de estado de Alejandro (`design/system.md` de la rama `design/mi-practica-moderna`) siguiendo las pantallas de `docs/diseno/`. Yo indiqué el resultado visual, revisé capturas del navegador en tres estados (éxito, revisión y error 409) y ejecuté `npm test` y `npm run build`.

Actualización 26/11/2026 — APE-006, ajustes visuales de la app: Claude Code (Anthropic) dejó el banner rectangular, puso el logo de la UNL en la barra lateral y agregó el contador con botones − y + a los campos de semana y horas de E4. Yo pedí los cambios con imágenes de referencia, revisé una captura del navegador y ejecuté `npm test` y `npm run build`.

Actualización 26/11/2026 — base del frontend por roles: Claude Code (Anthropic), como asistente de desarrollo en terminal, implementó en Angular el marco común (componentes compartidos de interfaz, menú por rol, rutas perezosas y datos de demostración) a partir de los prototipos de `docs/diseno/`. Yo definí que se implemente por fases con un PR por rol, revisé capturas del navegador (estudiante, coordinador y la pantalla E4), y comprobé que `npm test` y `npm run build` pasan. Una primera ejecución se interrumpió por límite de uso y la completé revisando el estado en que quedó.

Actualización 26/11/2026 — pantallas del estudiante en Angular: Claude Code (Anthropic) implementó las 9 pantallas del rol estudiante a partir de los prototipos de `docs/diseno/estudiante/` y de los datos de demostración del prototipo del backend. Yo definí el alcance y el orden por fases, revisé capturas del navegador contra los prototipos y comprobé que `npm test` (94 pruebas) y `npm run build` pasen. Las cifras difieren de las capturas de `docs/diseno/` porque aquí se usan los datos del repositorio.

Actualización 27/11/2026 — propuesta visual de todos los roles (`docs/diseno/`): Claude Code (Anthropic), como asistente de desarrollo en terminal, generó los prototipos HTML navegables de los 8 roles a partir del mapa de pantallas, la especificación y los datos del prototipo del repositorio, y con él construí la base común de componentes. Yo definí el estilo con imágenes de referencia, elegí qué incluir en cada rol, revisé capturas del navegador, probé las descargas de CSV y la legalización de anexos, y verifiqué que todos los enlaces entre pantallas existan. Algunos datos de ejemplo son inventados y se indican en el README.

Actualización 27/11/2026 — organización de `docs/diseno/`: Claude Code (Anthropic) reorganizó las pantallas en una carpeta por rol, reescribió los enlaces entre ellas, generó las capturas y redactó los README con la galería. Yo pedí la estructura y que se viera bien en el repositorio, revisé las capturas y comprobé que las referencias de los README apunten a archivos existentes.

Actualización 26/11/2026 — nueva mascota: Claude Code (Anthropic) recortó la imagen del oso que yo entregué, la dejó como archivo con fondo transparente y la reemplazó en la aplicación Angular y en los prototipos de `docs/diseno/`, quitando la máscara de difuminado que solo servía para el oso anterior y regenerando las 46 capturas. Yo elegí la imagen y revisé las capturas del navegador (prototipos y aplicación), y comprobé que `npm test` (122 pruebas) y `npm run build` pasen. Los permisos de uso de la mascota siguen pendientes de confirmar.

Actualización 27/11/2026 — oso animado: Claude Code (Anthropic) separó el brazo que saluda del oso en una capa propia, y con ella animó la mascota (respirar, saludar, saltar y balancearse, con reacción al mouse y al clic y un globito de saludo) en la aplicación Angular y en los prototipos de `docs/diseno/`. Yo pedí la animación y definí qué movimientos tendría, revisé el resultado en el navegador (cuadros del saludo y el globito) y comprobé que `npm test` (129 pruebas) y `npm run build` pasen. Con la preferencia de «reducir movimiento» del sistema el oso queda quieto. Además, Claude Code encontró y corrigió un defecto de diseño que yo señalé con una captura: en ventanas muy anchas el contenido tenía un tope de 1200 px mientras el banner seguía estirándose, y quedaba espacio en blanco a los lados de las tarjetas; lo reproduje midiendo en el navegador a varios anchos y verifiqué que tras el arreglo el banner y las tarjetas quedan alineados.

Actualización 29/11/2026 — pantallas de todos los roles en Angular: Claude Code (Anthropic), como asistente de desarrollo en terminal, implementó a partir de los prototipos de `docs/diseno/` las pantallas del tutor de la entidad (PR #164), tutor académico (#165), coordinador (#166), director (#167), secretaría (#168), analista (#177) y entidad receptora (#178), cada una con datos simulados sobre `core/demo`, sus pruebas y capturas. Yo definí el alcance por fases con un PR por rol, revisé las capturas del navegador contra los prototipos, corrí `npm test` y `npm run build` en cada rol y revisé los PR antes de subirlos. Estos PR no editaron este archivo, para evitar conflictos; esta entrada los cubre a todos. Además, al revisar secretaría se detectó que los prototipos citaban «RF-04» al legalizar un anexo; según la especificación la legalización de una sola vez corresponde a RF-20, y se corrigió en `docs/diseno/secretaria/` y en sus capturas. Además, Claude Code implementó el issue #158 (PR #180): la cola de pendientes y la revisión de reportes e informes finales del tutor académico, conectadas a la API real, con el modo demo intacto. Yo decidí qué mostrar con los datos que da la API y qué hacer con las pantallas sin API real, revisé el resultado y lo probé de punta a punta contra el backend con una cuenta de demostración local (login, cola, validar, devolver, errores y sin conexión), además de ejecutar `npm test` y `npm run build`. Los informes finales solo se verificaron con pruebas automáticas porque la semilla de demostración no trae ninguno. Tras la revisión de Jaime en el PR #180, Claude Code corrigió dos puntos: la descarga de la evidencia como blob con el cliente autenticado, indicando la versión de cada PDF, y que la decisión sobre un informe use solo el id del informe mostrado y se deshabilite si la cola quedó desactualizada. Yo verifiqué las correcciones de punta a punta contra el backend con PDFs de dos versiones y comprobé la base de datos; al revisar las capturas detecté dos defectos visuales que las pruebas no mostraban (un aviso aplastado y columnas desalineadas) y se corrigieron.

Actualización 30/11/2026 — issue #184, pantalla real del tutor de entidad: Claude Code (Anthropic) implementó la lista de practicantes, los reportes por confirmar y la confirmación de reportes conectados a la API real, con sus pruebas. Yo decidí esperar a que el backend expusiera la confirmación en lugar de apoyarme en el error 409, y verifiqué el resultado de punta a punta contra el backend con una cuenta de demostración local: que un doble clic envíe un solo POST, que el 409 se muestre como «ya confirmado», que la cola no incluya lo ya confirmado y que el reporte de otro tutor no se vea. Al revisar las capturas detecté que se mostraban códigos crudos del modelo y un estado inventado, que las pruebas daban por buenos; se corrigieron con las etiquetas del modelo. Las evidencias de los reportes se muestran como texto porque su descarga autenticada queda fuera de este corte.

Actualización 30/11/2026 — issue #184, boceto de P-01: Claude Code (Anthropic) leyó el código y el spec y redactó `docs/boceto-p01-informe-comunitario.md`. Yo definí dónde dejar el boceto y que no se construyera la pantalla de confirmación hasta tener el cambio de backend, verifiqué cada referencia de línea citada contra el repositorio y corregí un código de error que el borrador tenía mal. El boceto no decide quién registra el informe: lo deja a quien corresponde decidir P-01.

**Firma**: Ivett Zaragocín

---

## Integrante: Doménica Rojas

**Fecha**: 11/10/2026

| Herramienta | Actividad | Alcance (qué hizo la IA / qué revisó el humano) | Revisión |
| --- | --- | --- | --- |
| Pi (asistente de desarrollo en terminal) | Implementación del prototipo D1–D2 / S1–S2 para Director y Secretaría de Carrera (PR #68). |Definí, junto con el equipo, el alcance funcional del prototipo, estableciendo permisos de consulta para el Director, legalización de anexos para Secretaría y persistencia del estado mediante cookies. Pi apoyó en la implementación de vistas, plantillas, rutas, pruebas y módulos auxiliares, así como en la resolución de observaciones técnicas identificadas durante la revisión del código. | Verifiqué las funcionalidades implementadas mediante la ejecución de las pruebas automatizadas (10/10 OK), la revisión manual de las interfaces en el navegador y la comprobación de las correcciones solicitadas durante el proceso de revisión. |

Actualización del 09/11/2026 — Issue #110: Se registraron las evidencias de mi participación en la planificación técnica (PR #4) y en el desarrollo del prototipo de Director y Secretaría de Carrera (PR #68), junto con la reflexión individual correspondiente en docs/contribuciones.md. La prueba cruzada del archivo README.
**Firma**: Doménica Rojas
