# Design System · Prácticas UNL

Artefacto complementario de SDD (no es un archivo nativo de Spec Kit). Fija las reglas de interfaz que siguen las pantallas de [`docs/diseno/`](diseno/README.md) y el frontend Angular. La fuente de verdad de los valores es [`frontend/src/styles.css`](../frontend/src/styles.css); este documento explica **qué significan y cuándo se usan**.

| Relación | Documento |
| --- | --- |
| Qué se construye y para quién | [`specs/001-seguimiento-practicas/spec.md`](../specs/001-seguimiento-practicas/spec.md) |
| Cómo se construye | [`specs/001-seguimiento-practicas/plan.md`](../specs/001-seguimiento-practicas/plan.md) |
| Qué endpoint consume cada pantalla | [`docs/matriz-front-api.md`](matriz-front-api.md) |
| Prototipos (46 pantallas, 8 roles) | [`docs/diseno/`](diseno/README.md) |
| Flujo y trazabilidad de la APE 7 | [`docs/trazabilidad-ape007.md`](trazabilidad-ape007.md) |
| Revisión de accesibilidad | [`docs/accesibilidad-ape007.md`](accesibilidad-ape007.md) |

## 1. Propósito y usuarios

El sistema reemplaza el seguimiento en papel y correo de las prácticas preprofesionales de la Carrera de Computación. La interfaz tiene que servir a **ocho roles** que entran con frecuencias muy distintas:

| Rol | Frecuencia | Tarea principal | Consecuencia de diseño |
| --- | --- | --- | --- |
| Estudiante | semanal | registrar su reporte y ver sus horas | el formulario E4 debe completarse sin ayuda (RNF-07: < 5 min) |
| Tutor académico | semanal | validar o devolver reportes | cola de pendientes primero, decisión con observación obligatoria |
| Tutor de la entidad | semanal | confirmar reportes | pocas pantallas, lenguaje no universitario |
| Coordinador | diaria | alertas, cierres, consolidado | tablas densas con filtros |
| Director, Secretaría, Analista, Rectorado | ocasional | consultar y legalizar | solo lectura, sin acciones ocultas |

## 2. Acuerdos de la ACD 7 (aula invertida)

| Tema de la ACD 7 | Acuerdo que entra al sistema |
| --- | --- |
| DCU · UI, UX, CX y usabilidad (ISO 9241-210, ISO 9241-11) | Se diseña para la tarea, no para la pantalla. La usabilidad se escribe como requisito medible (RNF-07) y no como «fácil de usar». La CX incluye lo que pasa fuera de la app: el estudiante no debe ir a la oficina a preguntar por qué se le devolvió un reporte, así que la observación del tutor se muestra en E5. |
| Heurísticas de Nielsen | H1 visibilidad del estado: insignia de estado en cada reporte y barra de horas. H5 prevención de errores: el formulario avisa la regla «un reporte por semana» **antes** de enviar. H9 recuperación: cada código HTTP tiene un mensaje para la persona ([`core/errores.ts`](../frontend/src/app/core/errores.ts)). |
| IA en el flujo de diseño | La IA propone direcciones (prototipos generados) y el grupo decide. Su uso se declara en [`docs/declaracion-ia.md`](declaracion-ia.md). |
| Temas 2 a 4 de la ACD 7 | _Pendiente: completar con los acuerdos de los otros tres temas expuestos._ |

## 3. Principios UI/UX

1. **El estado primero.** Toda pantalla responde «¿cómo voy?» antes que «¿qué hago?»: horas validadas, en revisión y faltantes arriba.
2. **Prevenir antes que corregir.** Las reglas del negocio (semana única, tope de horas de ayudantía) se muestran junto al campo; el backend sigue siendo quien las hace cumplir.
3. **El color nunca va solo.** Cada estado lleva ícono y texto (`app-insignia`, `app-pasos`); el color solo refuerza.
4. **Mensajes para personas.** Nunca se muestran textos técnicos del servidor (`IntegrityError`, `409 Conflict`, trazas). `mensajeDeError()` traduce cada código.
5. **Navegación propia, no del navegador.** Cada pantalla secundaria tiene su enlace de regreso y el menú lateral marca la ruta actual (`aria-current="page"`); nada depende del botón «Atrás».
6. **Una acción principal por pantalla.** Un solo `.boton` primario; el resto son `.boton-secundario` o enlaces.

## 4. Identidad visual

Estilo «SIAAF renovado»: continuidad con el sistema académico que la comunidad UNL ya conoce, con barra lateral azul marino, mascota y logo UNL, tarjetas crema redondeadas y tipografía Poppins.

### 4.1 Colores de marca y superficie

| Token | Valor | Uso |
| --- | --- | --- |
| `--color-primario` | `#252959` | botones principales, títulos, barra lateral |
| `--color-primario-claro` | `#2f4aa3` | degradado y *hover* del primario |
| `--color-enlace` | `#00509e` | enlaces y anillo de foco |
| `--color-acento` | `#8fcbf0` | borde superior decorativo de tarjetas (no transmite información) |
| `--color-fondo` | `#f6f1e7` | fondo de página |
| `--color-superficie` | `#fffdf8` | tarjetas y paneles |
| `--color-texto` / `--color-texto-suave` | `#212121` / `#5a6068` | texto principal / secundario |
| `--color-borde` | `#e6dfd0` | separadores decorativos (no para bordes de controles) |
| `--color-borde-control` | `#7b838c` | borde de campos y del `Contador` (3,84:1, WCAG 1.4.11) |

### 4.2 Tokens semánticos

Cada par se usa siempre junto (texto sobre su fondo). Contrastes medidos con la fórmula de WCAG 2.2 en [`accesibilidad-ape007.md`](accesibilidad-ape007.md).

| Significado | Texto / borde | Fondo | Contraste | Ícono |
| --- | --- | --- | --- | --- |
| Éxito | `--color-exito` `#2e7d32` | `--color-exito-fondo` `#e6f4e7` | 4,51:1 | ✓ |
| Información | `--color-info` `#0b3f7a` | `--color-info-fondo` `#e1ecfa` | 8,76:1 | i |
| Advertencia | `--color-aviso` `#7a5200` | `--color-aviso-fondo` `#fff3cd` | 6,25:1 | ⚠ |
| Error | `--color-error` `#b71c1c` | `--color-error-fondo` `#fde8e8` | 5,60:1 | ⚠ + `role="alert"` |

Estados de un reporte semanal (dominio):

| Estado | Token | Contraste | Texto visible |
| --- | --- | --- | --- |
| En revisión | `--estado-revision` sobre `--estado-revision-fondo` | 5,83:1 | «En revisión» + reloj |
| Validado | `--estado-validado` sobre `--estado-validado-fondo` | 4,81:1 | «Validado» + check |
| Devuelto | `--estado-devuelto` sobre `--estado-devuelto-fondo` | 5,92:1 | «Devuelto» + alerta |

### 4.3 Tipografía

| Nivel | Uso | Regla |
| --- | --- | --- |
| Familia | todo el sitio | `--fuente`: Poppins (400, 500, 600 locales en `docs/diseno/assets/fonts`) con *fallback* de sistema |
| Título de página | `h1` del banner | uno por pantalla |
| Título de tarjeta | `h2` de `app-tarjeta` | enlazado con `aria-labelledby` |
| Cifras | KPI, horas | `font-variant-numeric: tabular-nums` para que las columnas no bailen |

### 4.4 Espaciado, radios y sombra

Escala de 4 px: `--espacio-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 24 · `-6` 32 · `-7` 48. Radios `--radio` 12 px (controles) y `--radio-tarjeta` 18 px. Una sola sombra (`--sombra`). No se usan valores sueltos fuera de la escala en componentes nuevos.

### 4.5 Movimiento

Curva única `--ease`. Con `prefers-reduced-motion: reduce` se anulan animaciones y la mascota queda quieta.

## 5. Navegación

- **Shell** ([`layout/shell.html`](../frontend/src/app/layout/shell.html)): barra lateral con el menú del rol (`<nav aria-label="Menú del módulo">`), barra superior con notificaciones y menú de usuario, y `<main id="contenido">`.
- **Rutas por rol**: `/estudiante`, `/tutor-academico`, `/coordinador`… cada una con carga diferida y protegida por `dashboardGuard`. Cada ruta declara su `title` («Registrar horas · Prácticas UNL»).
- **Secciones dentro de una práctica**: `app-pestanas` (Resumen · Plan · Reportes) con enlaces reales del router, no pestañas simuladas con JavaScript.

## 6. Componentes reutilizables

Viven en [`frontend/src/app/shared/ui`](../frontend/src/app/shared/ui) y se importan desde `shared/ui/index.ts`.

| Componente | Para qué | Regla de uso |
| --- | --- | --- |
| `app-tarjeta` | agrupar contenido con título | `section` con `aria-labelledby`; `span` de 12 columnas en `.grilla` |
| `app-aviso` | mensaje en línea éxito/info/advertencia/error | `bad` se anuncia como `alert`, el resto como `status` |
| `app-insignia` | estado de un reporte o práctica | siempre ícono + texto |
| `app-estado-pantalla` | cargando, vacío y error de una carga | uno por bloque que pide datos a la API |
| `app-vacio` | lista sin elementos | título + qué hacer |
| `app-barra-horas` | validadas / en revisión / requeridas | `role="img"` con `aria-label` y leyenda numérica |
| `app-contador` | horas con botones − / + | botones con `aria-label`; acepta teclado y escritura |
| `app-kpi`, `app-kpi-grid` | indicadores | valor + etiqueta + nota |
| `app-pasos` | línea de seguimiento | símbolo y texto, no solo color |
| `app-pestanas` | secciones con rutas | `aria-current="page"` en la activa |

Clases globales: `.boton`, `.boton-secundario`, `.campo` (+ `.campo--error`, `.campo__mensaje`), `.tarjeta`, `.aviso-*`, `.sr-only`.

**Tabla o tarjetas.** Listas para comparar filas (reportes por semana, prácticas de la carrera) van en **tabla**, porque se leen por columna (semana, horas, estado). Datos de una sola entidad (mi práctica, un reporte) van en **tarjetas**. Una acción con datos de entrada va en **formulario** de una columna.

## 7. Estados de una pantalla

Toda carga pasa por `EstadoUi` ([`core/estado-ui.ts`](../frontend/src/app/core/estado-ui.ts)):

| Estado | Qué ve la persona | Componente |
| --- | --- | --- |
| Cargando | «Cargando…» anunciado con `role="status"` | `app-estado-pantalla` |
| Vacío | título + qué hacer («Aún no registraste reportes») | `app-vacio` |
| Error | mensaje traducido + acción posible | `app-aviso tipo="bad"` |
| Éxito | el contenido; tras enviar, aviso de éxito y el nuevo estado | contenido + `app-aviso tipo="ok"` |

Acción por código HTTP (`accionDeError()`): 400 marca los campos y conserva lo escrito; 401 lleva a iniciar sesión; 403 oculta la acción; 404 vuelve al selector; 409 conserva el formulario (semana duplicada) o deshabilita el envío (práctica no en curso).

## 8. Reglas responsivas

| Ancho | Cambio | Dónde |
| --- | --- | --- |
| > 1100 px | barra lateral fija + contenido en grilla de 12 columnas (`.span-4` … `.span-8`) | `styles.css`, `shell.css` |
| ≤ 1100 px | la barra lateral pasa a panel superpuesto que se abre con «Abrir menú» (`aria-expanded`, velo de fondo); toda tarjeta ocupa las 12 columnas; los datos de tres columnas pasan a dos; el detalle de un reporte pasa a una columna; se oculta el nombre del usuario (queda su avatar) | `shell.css`, `styles.css`, `features/*/pantalla.css` |
| ≤ 640 px | la barra superior oculta el título de la página (el banner lo repite) | `shell.css` |

Lo que **no** cambia en móvil: todas las acciones siguen disponibles (no se ocultan funciones por el tamaño), los botones de la barra superior miden 44 × 44 px y el orden de lectura es el mismo que el del DOM. Las tablas anchas se revisan en móvil en [`trazabilidad-ape007.md`](trazabilidad-ape007.md) (prototipo del flujo).

## 9. Accesibilidad (objetivo WCAG 2.2 AA)

- Contraste de texto ≥ 4,5:1 y de controles e íconos con información ≥ 3:1.
- Foco visible en todo elemento interactivo: `:focus-visible { outline: 3px solid var(--color-enlace) }` (7,06:1 sobre el fondo).
- Todo campo tiene `<label>` o `aria-label`; los mensajes de error se enlazan con `aria-describedby`.
- Todo se puede operar con teclado; los menús desplegables exponen `aria-expanded` y `aria-controls`.
- Íconos decorativos con `aria-hidden="true"`; gráficos con `role="img"` y texto alternativo.
- La revisión hecha, con sus resultados y ajustes, está en [`accesibilidad-ape007.md`](accesibilidad-ape007.md).

## 10. Cómo cambiar este sistema

1. Un color o espacio nuevo se agrega como token en `styles.css`, nunca como valor suelto en un componente.
2. Un componente que se repite en dos features se sube a `shared/ui` con su prueba.
3. Si el cambio afecta un par de colores, se vuelve a medir su contraste y se actualiza la tabla 4.2.

## Fuentes

- W3C (2023). *Web Content Accessibility Guidelines (WCAG) 2.2*. https://www.w3.org/TR/WCAG22/
- ISO 9241-210:2019. *Diseño centrado en las personas para sistemas interactivos*.
- ISO 9241-11:2018. *Usabilidad: definiciones y conceptos*.
- Nielsen, J. (1994, act. 2024). *10 Usability Heuristics for User Interface Design*. Nielsen Norman Group.
- Angular. *Documentación oficial*. https://angular.dev/
