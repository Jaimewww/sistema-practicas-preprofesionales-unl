# APE 007 · Prototipo del flujo de reportes semanales (estudiante)

[← Volver a Estudiante](../README.md)

Dos vistas conectadas del rol estudiante, en escritorio (1440 px) y móvil (390 px), con navegación, acciones, retroalimentación y un estado de error. El prototipo navegable está en los HTML de esta carpeta padre: [`04-reportes-semanales.html`](../04-reportes-semanales.html) y [`06-nuevo-reporte-semanal.html`](../06-nuevo-reporte-semanal.html).

## Flujo

```text
E2 · Pestaña Reportes (04)
  └─ «Nuevo reporte semanal» o «Reportar» en la semana pendiente
       └─ E4 · Nuevo reporte semanal (06)
            ├─ Enviar reporte ─ éxito ──────────────► vuelve a E2 · Reportes (04)
            ├─ error 400 (campos) ─ resumen + error junto a cada campo; corrige y reenvía
            ├─ error 409 (semana duplicada) ─ aviso arriba del formulario, conserva lo escrito
            │     └─ «abra el reporte ya enviado» ───► E5 · Reporte semanal (07)
            └─ Cancelar ────────────────────────────► vuelve a E2 · Reportes (04)
E2 · Reportes (04) ─ «Ver» / «Corregir» en cada fila ─► E5 · Reporte semanal (07)
```

El 409 usa el mensaje real del backend (`backend/apps/reportes/models.py`, `MENSAJE_SEMANA_DUPLICADA`): «La práctica ya tiene un reporte registrado para esa semana.», seguido del siguiente paso: «Elija otra semana o abra el reporte ya enviado.».

Para ver los estados en el navegador: en E4, los botones «Simular errores de validación» (400) y «Simular semana duplicada (409)». El 409 también se abre directo con `06-nuevo-reporte-semanal.html#409`.

## Capturas

| Vista | Ancho | Estado | Archivo |
|---|---|---|---|
| E2 · Reportes | 1440 px | Inicial (parte superior) | [04-reportes-escritorio.png](04-reportes-escritorio.png) |
| E2 · Reportes | 1440 px | Tabla de reportes | [04-reportes-escritorio-tabla.png](04-reportes-escritorio-tabla.png) |
| E2 · Reportes | 390 px | Inicial, menú como botón «Abrir menú» | [04-reportes-movil.png](04-reportes-movil.png) |
| E2 · Reportes | 390 px | Tabla con desplazamiento horizontal propio | [04-reportes-movil-tabla.png](04-reportes-movil-tabla.png) |
| E4 · Nuevo reporte | 1440 px | Formulario vacío | [06-formulario-escritorio.png](06-formulario-escritorio.png) |
| E4 · Nuevo reporte | 390 px | Formulario vacío | [06-formulario-movil.png](06-formulario-movil.png) |
| E4 · Nuevo reporte | 1440 px | Error 409, semana duplicada | [06-error-409-escritorio.png](06-error-409-escritorio.png) |
| E4 · Nuevo reporte | 390 px | Error 409, semana duplicada | [06-error-409-movil.png](06-error-409-movil.png) |

Capturas tomadas con Chromium sin interfaz. A 390 px la página no se desborda en horizontal; solo la tabla se desplaza dentro de su propio contenedor.

## Por qué estos componentes

- **Tabla para el listado (E2).** El estudiante compara sus reportes por columna: semana, horas y estado. En móvil la tabla queda dentro de un contenedor con desplazamiento horizontal, para no romper el ancho de la página ni perder columnas.
- **Formulario de una columna (E4).** Se llena de arriba abajo en el mismo orden en escritorio y móvil: semana, actividades, horas, evidencias. Cada campo tiene su etiqueta visible y su error junto a él (400).
- **Aviso con `role="alert"` para el 409.** El error no es de un campo sino del reporte entero, por eso va arriba del formulario, lo anuncian los lectores de pantalla y conserva lo escrito. Usa icono y texto, no solo color, y ofrece el siguiente paso con un enlace al reporte ya enviado.
- **Insignia con marca y texto para los estados.** Validado, Devuelto, En revisión y Sin reporte se distinguen por la palabra, no solo por el color.
