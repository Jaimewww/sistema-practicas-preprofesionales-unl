# Revisión básica de accesibilidad · APE 7

Alcance: pantalla **E4 Registrar horas** (`/estudiante/reportes/nuevo`) en modo simulado, más los tokens de color de [`frontend/src/styles.css`](../frontend/src/styles.css). Referencia: WCAG 2.2 nivel AA. Fecha: 2026-12-11.

## 1. Resultado

| Comprobación | Criterio WCAG | Cómo se hizo | Resultado |
| --- | --- | --- | --- |
| Contraste de texto | 1.4.3 (4,5:1) | fórmula de luminancia relativa sobre cada par de tokens (tabla 2) | ✓ 15 de 15 pares de texto |
| Contraste de controles | 1.4.11 (3:1) | mismo cálculo sobre bordes de campos | ✗ → ✓ tras el ajuste A1 |
| Navegación por teclado | 2.1.1 | 25 pulsaciones de Tab en Chromium sobre E4 en modo demo (`useMock: true`, componente `NuevoReporte`), a 1440 × 900 y 390 × 844 (script en §4) | ✓ 16 elementos alcanzados en escritorio y 12 en móvil; ⚠ ver L5 |
| Foco visible | 2.4.7 | `:focus-visible` y contorno calculado de cada elemento enfocado | ✓ 16/16: contorno 3 px `#00509e` (2 px en el contenedor del `Contador`) |
| Etiquetas de campos | 3.3.2, 4.1.2 | todo `input`/`select`/`textarea` tiene `<label for>` o `aria-label` | ✓ 3/3 campos; los botones − / + dicen «Disminuir/Aumentar horas» |
| Mensajes de error | 3.3.1 | error de horas con 0 h | ✓ texto + `role="alert"`; ⚠ ver L1 |
| Reflujo a 390 px | 1.4.10 | `scrollWidth` del documento | ✓ 390 = ancho de la vista, sin desplazamiento horizontal |
| Idioma | 3.1.1 | `<html lang>` | ✓ `es` |

## 2. Contraste de los tokens

| Par | Colores | Contraste | Resultado |
| --- | --- | --- | --- |
| texto / fondo | `#212121` sobre `#f6f1e7` | 14,30:1 | AA |
| texto / superficie | `#212121` sobre `#fffdf8` | 15,84:1 | AA |
| texto suave / superficie | `#5a6068` sobre `#fffdf8` | 6,25:1 | AA |
| texto suave / fondo | `#5a6068` sobre `#f6f1e7` | 5,64:1 | AA |
| primario / superficie | `#252959` sobre `#fffdf8` | 13,41:1 | AA |
| enlace / superficie | `#00509e` sobre `#fffdf8` | 7,82:1 | AA |
| blanco / botón primario | `#ffffff` sobre `#252959` | 13,64:1 | AA |
| blanco / botón *hover* | `#ffffff` sobre `#2f4aa3` | 7,99:1 | AA |
| éxito | `#2e7d32` sobre `#e6f4e7` | 4,51:1 | AA (justo) |
| advertencia | `#7a5200` sobre `#fff3cd` | 6,25:1 | AA |
| error | `#b71c1c` sobre `#fde8e8` | 5,60:1 | AA |
| información | `#0b3f7a` sobre `#e1ecfa` | 8,76:1 | AA |
| en revisión | `#8a5300` sobre `#fff5db` | 5,83:1 | AA |
| validado | `#1e7b34` sobre `#ebf6ee` | 4,81:1 | AA |
| devuelto | `#b42318` sobre `#fef0ee` | 5,92:1 | AA |
| anillo de foco / fondo | `#00509e` sobre `#f6f1e7` | 7,06:1 | ≥ 3:1 |
| borde de control (nuevo) | `#7b838c` sobre `#ffffff` | 3,84:1 | ≥ 3:1 |
| borde decorativo | `#e6dfd0` sobre `#fffdf8` | 1,30:1 | solo decorativo, no en controles |
| barra «en revisión» / pista | `#8db4dc` sobre `#e4e7ec` | 1,75:1 | ⚠ ver L2 |

## 3. Ajustes y limitaciones

| Id | Tipo | Hallazgo | Acción |
| --- | --- | --- | --- |
| A1 | Ajuste hecho | El borde del campo del `Contador` usaba `--color-borde` (1,30:1), por debajo del 3:1 que pide 1.4.11 para controles. | Token nuevo `--color-borde-control: #7b838c` (3,84:1), usado por `.campo` y por `app-contador`. |
| A2 | Ajuste hecho | `EstadoPantalla` existía copiado en 8 features. | Unificado en `shared/ui`, con pruebas de `role="status"` (cargando) y `role="alert"` (error). |
| L1 | Limitación | Los errores de campo se anuncian (`role="alert"`) pero no se asocian al campo con `aria-describedby` ni se marca `aria-invalid`. Además, el texto de ayuda («Cuentan para su avance…») también se pinta en rojo cuando hay error y parece un segundo error. | Pendiente: enlazar el id del mensaje de error en `aria-describedby`, agregar `aria-invalid` y dejar la ayuda en `--color-texto-suave`. |
| L2 | Limitación | En `app-barra-horas`, el tramo «en revisión» casi no se distingue de la pista (1,75:1). | Atenuado: la barra tiene `role="img"` con `aria-label` y la leyenda repite las cifras en texto. Pendiente: oscurecer `--horas-revision` o agregar un patrón. |
| L3 | Limitación | El trato mezcla tú y usted («Debes reportar al menos 1 hora» / «Cuentan para su avance»). | Pendiente: unificar en usted, como el resto del sistema. |
| L4 | Alcance | La revisión es automática y sobre una pantalla; no se probó con lector de pantalla ni con personas usuarias. | Pendiente para una iteración con NVDA/Orca. |
| L5 | Alcance | El recorrido con Tab solo registra qué elementos alcanza el foco y si muestran un indicador visible. No comprueba por sí solo la ausencia de trampas de foco (no recorre hacia atrás con Shift+Tab ni abre diálogos o menús) ni cubre el formulario real (`NuevoReporteReal`, modo `useMock: false`) con sus estados de envío. | Pendiente: repetir el recorrido sobre `NuevoReporteReal` y comprobar trampas de foco por separado. |

## 4. Evidencia

| Archivo | Qué muestra |
| --- | --- |
| [`foco-contador-semana.png`](diseno/estudiante/ape007/accesibilidad/foco-contador-semana.png) | foco visible en el campo Semana (contorno del contenedor) |
| [`foco-boton-registrar.png`](diseno/estudiante/ape007/accesibilidad/foco-boton-registrar.png) | foco visible en el botón principal |
| [`e4-movil-390.png`](diseno/estudiante/ape007/accesibilidad/e4-movil-390.png) | E4 a 390 px: borde de control nuevo, error con texto, sin desborde |
| [`recorrido-teclado.cjs`](diseno/estudiante/ape007/accesibilidad/recorrido-teclado.cjs) | script de Playwright que recorre la pantalla con Tab y mide foco y ancho |

Para repetirlo: `cd frontend && npx ng serve --port 4307`; en otra terminal, `mkdir -p /tmp/ape007 && NODE_PATH=$(npm root -g) node docs/diseno/estudiante/ape007/accesibilidad/recorrido-teclado.cjs` (necesita Playwright y Chromium; las capturas se guardan en `/tmp/ape007`).
