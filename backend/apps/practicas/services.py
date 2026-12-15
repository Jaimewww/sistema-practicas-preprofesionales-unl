"""Servicios internos de ``Practica``: transiciones (T017, T008, RF-10), asignación
con copia de horas (T018, T010, RF-12) y registro de la fecha real de inicio
(T10, RF-11).

Mecanismo de bajo nivel para **llamadores internos de confianza**: valida la tabla de
``data-model.md``, comprueba el permiso de las aristas que solo produce el coordinador,
exige el motivo donde lo exige el diario y escribe el estado nuevo y su
``HistorialEstado`` en una sola transacción. No es una acción pública ni un cierre:
las condiciones de RF-09 (horas, informes, evaluación) y el alcance de lectura de
RF-11 son T019/T051/T054 y no viven aquí.
"""

from datetime import date, datetime

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.actividades.models import EvaluacionFinal, InformeEstudiante, InformeFinal
from apps.auditoria.models import MENSAJE_MOTIVO, HistorialEstado
from apps.carreras.models import ConfiguracionCarrera
from apps.practicas.models import Practica
from apps.reportes.services import horas_practica
from apps.usuarios.models import Usuario

Estado = Practica.Estado

MENSAJE_PRACTICA = "La práctica debe estar guardada para cambiar de estado."
MENSAJE_ESTADO_INVALIDO = (
    "El estado destino no pertenece al vocabulario de Practica.Estado."
)
MENSAJE_TRANSICION = "Transición no permitida: de «{origen}» a «{destino}»."
MENSAJE_TERMINAL = "La práctica está en «{estado}», un estado final sin transiciones."
MENSAJE_MOTIVO_TEXTO = "El motivo debe ser texto."
MENSAJE_AUTOR = "El autor de la transición debe ser un usuario guardado."
MENSAJE_COORDINADOR = (
    "Solo el coordinador activo de la carrera de la práctica puede suspenderla, "
    "reanudarla, cancelarla o cerrarla."
)

# Las siete aristas de data-model.md; cualquier otra es ilegal.
ARISTAS = {
    Estado.ASIGNADA: {Estado.EN_CURSO},
    Estado.EN_CURSO: {Estado.EN_REVISION_FINAL, Estado.SUSPENDIDA},
    Estado.EN_REVISION_FINAL: {Estado.EN_CURSO, Estado.CERRADA},
    Estado.SUSPENDIDA: {Estado.EN_CURSO, Estado.CANCELADA},
    Estado.CERRADA: set(),
    Estado.CANCELADA: set(),
}
ESTADOS_FINALES = {Estado.CERRADA, Estado.CANCELADA}
# Motivo obligatorio al suspender y cancelar (RF-13, Clarification de spec.md);
# reanudar no lo exige. Es la misma regla que HistorialEstado.
ARISTAS_CON_MOTIVO = {
    (Estado.EN_CURSO, Estado.SUSPENDIDA),
    (Estado.SUSPENDIDA, Estado.CANCELADA),
}
# Solo el coordinador activo de la carrera de la práctica suspende, reanuda,
# cancela y cierra (spec.md Clarification, RF-13, HU-08). Las demás aristas siguen
# siendo mecanismo interno: aprobar_plan ya exige al tutor académico.
ARISTAS_DE_COORDINADOR = {
    (Estado.EN_CURSO, Estado.SUSPENDIDA),
    (Estado.SUSPENDIDA, Estado.EN_CURSO),
    (Estado.SUSPENDIDA, Estado.CANCELADA),
    (Estado.EN_REVISION_FINAL, Estado.CERRADA),
}


def _exigir_coordinador_de(practica, autor, mensaje=MENSAJE_COORDINADOR):
    """El rol y la carrera salen de la fila guardada, no del objeto del llamador."""
    fila = (
        Usuario.objects.filter(pk=autor.pk).only("rol", "is_active", "carrera").first()
    )
    if not (
        fila is not None
        and fila.is_active
        and fila.rol == Usuario.Rol.COORDINADOR
        and fila.carrera_id == practica.carrera_id
    ):
        raise ValidationError({"autor": [mensaje]})


def cambiar_estado_practica(*, practica, nuevo_estado, autor, motivo=""):
    """Cambia el estado de ``practica`` y registra el historial en una transacción.

    Decide con la fila bloqueada y recién leída, nunca con el objeto del llamador
    (puede estar obsoleto), y devuelve esa instancia guardada. ``motivo`` queda en el
    historial y, al suspender o cancelar, en el campo de motivo, conservando lo
    anterior. Suspender, reanudar, cancelar y cerrar solo los produce el coordinador
    activo de la carrera de la práctica (clave «autor»). Ante un destino malformado,
    una arista inexistente, un estado final, un autor sin permiso o un motivo ausente
    (solo al suspender y cancelar) lanza ``ValidationError`` sin dejar ninguna
    escritura. Orden de los rechazos: estado final, destino inválido, arista ilegal,
    permiso y, por último, motivo.
    """
    if not getattr(practica, "pk", None):
        raise ValidationError({"practica": [MENSAJE_PRACTICA]})
    if not isinstance(nuevo_estado, str):
        raise ValidationError({"estado": [MENSAJE_ESTADO_INVALIDO]})
    if motivo is None:
        motivo = ""
    if not isinstance(motivo, str):
        raise ValidationError({"motivo": [MENSAJE_MOTIVO_TEXTO]})
    if not getattr(autor, "pk", None):
        raise ValidationError({"autor": [MENSAJE_AUTOR]})

    with transaction.atomic():
        bloqueada = Practica.objects.select_for_update().get(pk=practica.pk)
        origen = bloqueada.estado
        if origen in ESTADOS_FINALES:
            raise ValidationError({"estado": [MENSAJE_TERMINAL.format(estado=origen)]})
        if nuevo_estado not in Estado.values:
            raise ValidationError({"estado": [MENSAJE_ESTADO_INVALIDO]})
        if nuevo_estado not in ARISTAS.get(origen, ()):
            raise ValidationError(
                {
                    "estado": [
                        MENSAJE_TRANSICION.format(origen=origen, destino=nuevo_estado)
                    ]
                }
            )
        if (origen, nuevo_estado) in ARISTAS_DE_COORDINADOR:
            _exigir_coordinador_de(bloqueada, autor)
        texto = motivo.strip()
        if (origen, nuevo_estado) in ARISTAS_CON_MOTIVO and not texto:
            raise ValidationError({"motivo": [MENSAJE_MOTIVO]})
        campos = ["estado"]
        bloqueada.estado = nuevo_estado
        if nuevo_estado == Estado.SUSPENDIDA:
            bloqueada.motivo_suspension = texto
            campos.append("motivo_suspension")
        elif nuevo_estado == Estado.CANCELADA:
            bloqueada.motivo_cancelacion = texto
            campos.append("motivo_cancelacion")
        bloqueada.save(update_fields=campos)
        registro = HistorialEstado(
            practica=bloqueada,
            estado_anterior=origen,
            estado_nuevo=nuevo_estado,
            motivo=texto,
            autor=autor,
        )
        registro.full_clean()
        registro.save()
    return bloqueada


MENSAJE_CONFIGURACION = (
    "No hay una configuración de carrera vigente para esa modalidad: "
    "no se puede asignar la práctica."
)
MENSAJE_AUTOR_ASIGNACION = "El autor de la asignación debe ser un usuario guardado."


def _configuracion_vigente(carrera, modalidad, hoy):
    """Configuración de esa carrera y modalidad vigente en ``hoy``, o ``None``.

    La más reciente gana; la de mayor ``pk`` resuelve el empate del mismo día.
    """
    return (
        ConfiguracionCarrera.objects.filter(
            carrera=carrera, modalidad=modalidad, vigente_desde__lte=hoy
        )
        .order_by("-vigente_desde", "-pk")
        .first()
    )


def asignar_practica(
    *,
    estudiante,
    carrera,
    periodo,
    tipo,
    autor,
    entidad=None,
    subtipo="",
    proyecto_vinculacion="",
    tutor_entidad=None,
):
    """Crea la ``Practica`` asignada y su registro inicial de historial.

    Uso interno de confianza: el día se lee con ``timezone.localdate()`` en cada
    llamada y solo cuenta la configuración de la misma carrera y modalidad con
    ``vigente_desde`` no posterior a hoy; la más reciente gana y la de mayor ``pk``
    desempata. No hay respaldo a otra carrera, otra modalidad, una configuración
    futura ni horas del sistema: sin configuración vigente lanza ``ValidationError``
    («No hay una configuración de carrera vigente para esa modalidad: no se puede
    asignar la práctica.») sin escribir nada.

    Las horas se copian de esa configuración y el estado inicial es siempre
    ``asignada``: el llamador no puede fijar ni las horas ni el estado porque no son
    parámetros. La práctica se valida con ``full_clean()`` y se guarda junto con su
    ``HistorialEstado`` inicial (sin estado anterior, con este ``autor`` persistente)
    en una sola transacción; si el diario falla, no queda la práctica.
    """
    if not getattr(autor, "pk", None):
        raise ValidationError({"autor": [MENSAJE_AUTOR_ASIGNACION]})
    practica = Practica(
        estudiante=estudiante,
        carrera=carrera,
        entidad=entidad,
        periodo=periodo,
        tipo=tipo,
        subtipo=subtipo,
        proyecto_vinculacion=proyecto_vinculacion,
        tutor_entidad=tutor_entidad,
    )
    # Las reglas de tipo y del vínculo externo se resuelven antes del lookup de configuración.
    practica.clean()
    with transaction.atomic():
        configuracion = _configuracion_vigente(carrera, tipo, timezone.localdate())
        if configuracion is None:
            raise ValidationError({"carrera": [MENSAJE_CONFIGURACION]})
        practica.horas_requeridas = configuracion.horas_requeridas
        practica.estado = Estado.ASIGNADA
        practica.full_clean()
        practica.save()
        registro = HistorialEstado(
            practica=practica,
            estado_anterior=None,
            estado_nuevo=Estado.ASIGNADA,
            motivo="",
            autor=autor,
        )
        registro.full_clean()
        registro.save()
    return practica


MENSAJE_PRACTICA_INICIO = (
    "La práctica debe estar guardada para registrar su fecha real de inicio."
)
MENSAJE_AUTOR_INICIO = "El autor del registro debe ser un usuario guardado."
MENSAJE_COORDINADOR_INICIO = (
    "Solo el coordinador activo de la carrera de la práctica puede registrar "
    "su fecha real de inicio."
)
MENSAJE_ESTADO_INICIO = (
    "Solo una práctica «en curso» admite registrar su fecha real de inicio; "
    "está en «{estado}»."
)
MENSAJE_FECHA_TIPO = "La fecha real de inicio debe ser una fecha sin hora."
MENSAJE_FECHA_FUTURA = "La fecha real de inicio no puede ser posterior a hoy."
MENSAJE_FECHA_YA_REGISTRADA = (
    "La práctica ya tiene otra fecha real de inicio registrada: no se reemplaza."
)


def registrar_inicio_practica(*, practica, fecha, autor):
    """Registra la fecha real de inicio declarada por el coordinador de la carrera.

    Es una declaración **inicial** del dato: solo una práctica guardada «en curso»
    admite que el coordinador activo de **su** carrera (leído de la fila guardada
    del autor, no del objeto del llamador) fije ``fecha_inicio_real``. El rechazo
    de autor es el primero y no revela ni el estado ni la fecha ya guardada; el
    resto de los rechazos informa solo lo que el autor ya puede ver.

    ``fecha`` es un argumento **explícito** ``datetime.date`` y el servicio no
    infiere ninguna otra: no se deriva del período, del historial ni de
    ``fecha_registro``, y no se admite ``datetime`` —que hereda de ``date``— ni
    un valor futuro respecto de ``timezone.localdate()``, la única lectura del
    reloj. El día de hoy se acepta. Tampoco se valida que la fecha caiga dentro
    del período: esa regla de negocio está diferida.

    La primera escritura gana: una fecha distinta ya guardada se rechaza en
    «fecha» sin escribir, y repetir exactamente la misma devuelve la instancia
    sin escribir nada. La fila se bloquea con ``select_for_update()`` dentro de
    la transacción —igual que en ``cambiar_estado_practica``— y, además, la
    escritura es una actualización condicional (``fecha_inicio_real IS NULL``):
    en PostgreSQL ambas protegen la primera escritura, pero SQLite no soporta
    ``SELECT ... FOR UPDATE`` (no hace nada), y allí solo la condición de la
    actualización impide pisar una fecha rival.

    No cambia el estado, los motivos ni el ``HistorialEstado``, y no hay
    endpoint, formulario ni tarea programada asociados. Devuelve la instancia
    bloqueada con la fecha guardada.
    """
    if not getattr(practica, "pk", None):
        raise ValidationError({"practica": [MENSAJE_PRACTICA_INICIO]})
    if not getattr(autor, "pk", None):
        raise ValidationError({"autor": [MENSAJE_AUTOR_INICIO]})

    with transaction.atomic():
        bloqueada = Practica.objects.select_for_update().get(pk=practica.pk)
        _exigir_coordinador_de(bloqueada, autor, MENSAJE_COORDINADOR_INICIO)
        if isinstance(fecha, datetime) or not isinstance(fecha, date):
            raise ValidationError({"fecha": [MENSAJE_FECHA_TIPO]})
        if fecha > timezone.localdate():
            raise ValidationError({"fecha": [MENSAJE_FECHA_FUTURA]})
        if bloqueada.estado != Estado.EN_CURSO:
            raise ValidationError(
                {"estado": [MENSAJE_ESTADO_INICIO.format(estado=bloqueada.estado)]}
            )
        if bloqueada.fecha_inicio_real is not None:
            if bloqueada.fecha_inicio_real == fecha:
                return bloqueada
            raise ValidationError({"fecha": [MENSAJE_FECHA_YA_REGISTRADA]})
        escritas = Practica.objects.filter(
            pk=bloqueada.pk, fecha_inicio_real__isnull=True
        ).update(fecha_inicio_real=fecha)
        if not escritas:
            # Otra transacción escribió entre la lectura y la actualización: no se pisa.
            bloqueada.refresh_from_db(fields=["fecha_inicio_real"])
            if bloqueada.fecha_inicio_real != fecha:
                raise ValidationError({"fecha": [MENSAJE_FECHA_YA_REGISTRADA]})
        bloqueada.fecha_inicio_real = fecha
    return bloqueada


MENSAJE_PRACTICA_CIERRE = "La práctica debe estar guardada para cerrarla."
MENSAJE_AUTOR_CIERRE = "El autor del cierre debe ser un usuario guardado."
MENSAJE_COORDINADOR_CIERRE = (
    "Solo el coordinador activo de la carrera de la práctica puede cerrarla."
)
MENSAJE_ESTADO_CIERRE = (
    "Solo una práctica «en revisión final» puede cerrarse; está en «{estado}»."
)
MENSAJE_CIERRE_HORAS = (
    "Faltan horas validadas para cerrar la práctica "
    "({validadas} de {requeridas} h)."
)
MENSAJE_CIERRE_INFORME_ESTUDIANTE = (
    "Falta el informe final del estudiante validado para cerrar la práctica."
)
MENSAJE_CIERRE_INFORME_EXTERNO = (
    "Falta el informe externo del tutor de la entidad para cerrar la práctica."
)
MENSAJE_CIERRE_INFORME_VINCULACION = (
    "Falta el informe del proyecto de vinculación para cerrar la práctica "
    "comunitaria (pendiente de P-01)."
)
MENSAJE_CIERRE_EVALUACION = (
    "Falta la evaluación final del tutor académico para cerrar la práctica."
)


def cerrar_practica(*, practica, autor):
    """Cierra una práctica en revisión final si cumple todos los requisitos de RF-09.

    Solo el coordinador activo de la carrera de la práctica (leído desde la fila
    guardada) puede cerrarla, y únicamente desde ``en_revision_final``. Verifica
    de forma atómica con la fila bloqueada:

    1. 100 % de las horas requeridas validadas (solo reportes «validado»).
    2. Última versión del informe final del estudiante en estado «validado».
    3. Informe externo registrado (del tutor de la entidad en laboral; del
       proyecto de vinculación en comunitaria —sin omitir la condición mientras
       P-01 siga pendiente).
    4. Evaluación final registrada (conservando su resultado, sea «aprobada» o
       «no_aprobada»).

    Si falta uno o más requisitos, lanza ``ValidationError`` indicando cada uno
    sin modificar el estado ni escribir ``HistorialEstado``. Si todo se cumple,
    ejecuta ``en_revision_final → cerrada`` mediante ``cambiar_estado_practica``
    y devuelve la instancia cerrada.
    """
    if not getattr(practica, "pk", None):
        raise ValidationError({"practica": [MENSAJE_PRACTICA_CIERRE]})
    if not getattr(autor, "pk", None):
        raise ValidationError({"autor": [MENSAJE_AUTOR_CIERRE]})

    with transaction.atomic():
        bloqueada = Practica.objects.select_for_update().get(pk=practica.pk)
        _exigir_coordinador_de(bloqueada, autor, MENSAJE_COORDINADOR_CIERRE)
        if bloqueada.estado != Estado.EN_REVISION_FINAL:
            raise ValidationError(
                {"estado": [MENSAJE_ESTADO_CIERRE.format(estado=bloqueada.estado)]}
            )

        faltantes: dict[str, list[str]] = {}
        resumen_horas = horas_practica(bloqueada)
        if resumen_horas["horas_validadas"] < bloqueada.horas_requeridas:
            faltantes["horas_validadas"] = [
                MENSAJE_CIERRE_HORAS.format(
                    validadas=resumen_horas["horas_validadas"],
                    requeridas=bloqueada.horas_requeridas,
                )
            ]

        ultimo_informe = (
            InformeEstudiante.objects.filter(practica_id=bloqueada.pk)
            .order_by("-version")
            .first()
        )
        if (
            ultimo_informe is None
            or ultimo_informe.estado != InformeEstudiante.Estado.VALIDADO
        ):
            faltantes["informe_estudiante"] = [MENSAJE_CIERRE_INFORME_ESTUDIANTE]

        if not InformeFinal.objects.filter(practica_id=bloqueada.pk).exists():
            mensaje_externo = (
                MENSAJE_CIERRE_INFORME_VINCULACION
                if bloqueada.tipo == Practica.Tipo.COMUNITARIA
                else MENSAJE_CIERRE_INFORME_EXTERNO
            )
            faltantes["informe_externo"] = [mensaje_externo]

        if not EvaluacionFinal.objects.filter(practica_id=bloqueada.pk).exists():
            faltantes["evaluacion_final"] = [MENSAJE_CIERRE_EVALUACION]

        if faltantes:
            raise ValidationError(faltantes)

        return cambiar_estado_practica(
            practica=bloqueada,
            nuevo_estado=Estado.CERRADA,
            autor=autor,
            motivo="",
        )
