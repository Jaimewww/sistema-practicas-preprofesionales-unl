# Seguimiento: restauración de la sesión web

La entrega se divide en PRs dependientes: contrato de login solo por correo, sesión web en la API e integración de la restauración en Angular. La rama de seguimiento no se debe fusionar hasta integrar los cortes y ejecutar las comprobaciones de conjunto. La campana de notificaciones no forma parte de esta entrega.

## Deuda técnica: recargas rápidas

En la vista previa se observó que una recarga normal conservaba la sesión, pero varias recargas rápidas podían devolver al usuario al login. El registro mostró una renovación `200` seguida de un `401` sin cierre de sesión intermedio. La causa no está confirmada y este alcance no cambia la política de renovación ni de revocación. El seguimiento debe cubrir recargas consecutivas y comprobar que el cierre explícito sigue invalidando la sesión.

## Declaración de uso de IA

Se utilizó asistencia de IA para preparar la entrega, revisar el alcance y ejecutar comprobaciones. La prueba manual fue realizada por el responsable del cambio en una vista previa aislada.
