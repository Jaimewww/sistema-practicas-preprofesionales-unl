# pyright: reportMissingImports=false
"""Servicios de validación del reporte semanal: validar, devolver y reenviar (#122).

RF-03 (S3): el tutor académico valida o devuelve el reporte semanal y la
devolución exige observación. RF-04 (S4): cada decisión queda registrada en
``Validacion`` con su autor y su fecha. S5/S6: el reporte nace ``en_revision`` y
solo desde ahí se valida o se devuelve; la validación de un reporte lleva
``reporte`` (nunca ``plan``) y la ``CheckConstraint`` «exactamente uno» lo exige.

La devolución es **solo de estado**: deja la misma fila en «devuelto» para que el
estudiante corrija y reenvíe con ``reenviar_reporte``, que la vuelve a dejar
«en_revision». El reporte no tiene ``version`` (data-model §ReporteSemanal): la
que tiene versión es el plan, y esta unidad no inventa una ni migra nada (decisión
O1 del feature doc). ``validar_reporte`` no toca el plan ni el estado de la
práctica: solo marca el reporte y registra la validación. Las horas empiezan a
contar para el acumulado cuando el tutor las valida (S7); ``horas_practica`` las
proyecta en solo lectura para RF-05/HU-04 (#126), sin acumular contadores aparte.

``_exigir_tutor`` y ``_registrar_validacion`` se replican aquí con las mismas
claves de error que las de ``apps.actividades.services`` (decisión D2): el
constructor cambia ``plan`` por ``reporte`` y ningún servicio importa las
funciones privadas de otra app.

C-03 (#157, D1'): las evidencias PDF del reporte viven en ``EvidenciaReporte``
y su ``version`` numera las entregas; ``version_actual`` la deriva (la mayor, o
1 sin ninguna), ``guardar_evidencias`` las escribe y ``evidencias_atomicas``
borra los archivos ya escritos si la operación no termina.

Son acciones para **llamadores internos de confianza**: no hay DTOs ni
``PermissionDenied``; el permiso se falla cerrado con ``ValidationError`` en la
clave de actor, antes que el estado, y un rechazo no escribe nada. Las tres
acciones exigen la práctica «en_curso» (CU-01 2b, ``spec.md:497``): con la
práctica suspendida, cancelada o cerrada se rechazan con la clave «practica».
"""

from contextlib import contextmanager

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F, Max, Prefetch, Q, Sum
from django.utils import timezone

from apps.actividades.models import MENSAJE_OBSERVACION, Validacion
from apps.practicas.models import AsignacionTutor, Practica
from apps.reportes.models import (
    UMBRAL_REVISION_HORAS,
    EvidenciaReporte,
    ReporteSemanal,
)
from apps.usuarios.models import Usuario

Estado = ReporteSemanal.Estado
Decision = Validacion.Decision

MENSAJE_REPORTE = "El reporte debe estar guardado para cambiar de estado."
MENSAJE_AUTOR = "El autor de la acción debe ser un usuario guardado."
MENSAJE_ESTUDIANTE = (
    "Solo el estudiante de la práctica puede reenviar su reporte semanal."
)
MENSAJE_TUTOR = (
    "Solo el tutor académico activo de la práctica puede validar su reporte semanal."
)
MENSAJE_ESTADO_REPORTE = (
    "Transición no permitida: el reporte está en «{estado}» y solo se valida uno "
    "«en_revision»."
)
MENSAJE_PRACTICA_NO_EN_CURSO = (
    "La práctica está en «{estado}»: solo en una práctica en curso se valida, "
    "devuelve o reenvía un reporte semanal."
)
MENSAJE_REENVIO = (
    "No se puede reenviar el reporte: está en «{estado}»; "
    "solo se reenvía después de una devolución."
)


def horas_practica(practica):
    """Horas acumuladas de una práctica a partir de sus reportes guardados.

    Solo los reportes «validado» suman a ``horas_validadas`` y solo los
    «en_revision» a ``horas_en_revision``; un «devuelto» no cuenta en ninguna
    de las dos. ``horas_requeridas`` se lee de la práctica —el valor que copió
    la asignación— y ``horas_faltantes`` es la diferencia contra las validadas,
    con cero como piso para no reportar un faltante negativo.

    ``semana_en_revision`` es la señal de RF-02/S5 que el tutor ya usa: se
    enciende si algún reporte no devuelto supera ``UMBRAL_REVISION_HORAS`` (40).
    Se calcula con las horas guardadas, no con la marca ``requiere_revision``,
    para que la lectura no dependa de que esa columna esté sincronizada. Esta
    función solo lee: no crea, no actualiza y no acumula nada por su cuenta.
    """
    resumen = practica.reportes.aggregate(
        horas_validadas=Sum("horas_reportadas", filter=Q(estado=Estado.VALIDADO)),
        horas_en_revision=Sum("horas_reportadas", filter=Q(estado=Estado.EN_REVISION)),
    )
    validadas = resumen["horas_validadas"] or 0
    en_revision = resumen["horas_en_revision"] or 0
    requeridas = practica.horas_requeridas
    return {
        "horas_validadas": validadas,
        "horas_en_revision": en_revision,
        "horas_requeridas": requeridas,
        "horas_faltantes": max(0, requeridas - validadas),
        "semana_en_revision": practica.reportes.exclude(estado=Estado.DEVUELTO)
        .filter(horas_reportadas__gt=UMBRAL_REVISION_HORAS)
        .exists(),
    }


@contextmanager
def evidencias_atomicas():
    """Borra los PDF ya escritos si la operación no termina (C-03, D4/D5).

    La transacción revierte las filas, pero no los archivos: quien escribe
    evidencias registra cada ``(storage, nombre)`` en la lista que entrega este
    contexto **antes** de escribirlo y, ante cualquier excepción —incluido un
    fallo a mitad de la escritura o al confirmar la transacción que va dentro—,
    se eliminan antes de propagarla. ``delete`` ignora un nombre que no llegó a
    existir en el disco.
    """
    guardadas = []
    try:
        yield guardadas
    except BaseException:
        for storage, nombre in guardadas:
            storage.delete(nombre)
        raise


def version_actual(reporte):
    """Versión vigente del reporte: la mayor de sus evidencias, o 1 sin ninguna.

    D1': ``ReporteSemanal`` no tiene ``version`` (data-model §ReporteSemanal); la
    numeración de las entregas vive solo en ``EvidenciaReporte.version``.
    """
    mayor = reporte.evidencias.aggregate(mayor=Max("version"))["mayor"]
    return mayor or 1


def guardar_evidencias(*, reporte, version, autor, archivos, guardadas):
    """Guarda cada PDF ya validado como evidencia de ``version`` (D2, D1').

    ``autor`` es la fila guardada del actor que sube la versión (S7); el estado
    de revisión nace «en_revision».

    El nombre del cliente queda solo en ``nombre``; el archivo va a la ruta uuid
    de ``ruta_evidencia_reporte``. El nombre de cada archivo se suma a
    ``guardadas`` antes de escribirlo, para que ``evidencias_atomicas`` borre
    también un archivo escrito a medias si la escritura falla.
    """
    evidencias = []
    for archivo in archivos:
        evidencia = EvidenciaReporte(
            reporte=reporte,
            version=version,
            autor=autor,
            nombre=archivo.name,
            tamano_bytes=archivo.size,
        )
        campo = evidencia.archivo
        nombre = campo.field.generate_filename(evidencia, archivo.name)
        guardadas.append((campo.storage, nombre))
        guardado = campo.storage.save(
            nombre, archivo, max_length=campo.field.max_length
        )
        if guardado != nombre:
            guardadas.append((campo.storage, guardado))
        evidencia.archivo = guardado
        evidencia.save()
        evidencias.append(evidencia)
    return evidencias


def ultima_devolucion(reporte):
    """Última ``Validacion`` de devolución del reporte, o ``None`` si no hay.

    Es la lectura que cierra el bucle de corrección de HU-03 (RF-03, S6): el
    estudiante recupera la observación con la que el tutor devolvió su reporte.
    Se ordena por ``fecha`` y, en empate, por ``pk``: dos devoluciones del mismo
    reporte se resuelven por la última escrita y la lectura es determinista.
    Solo lee: no crea, actualiza ni borra nada.
    """
    if not getattr(reporte, "pk", None):
        return None
    return (
        Validacion.objects.filter(
            reporte_id=reporte.pk, decision=Decision.DEVUELTO
        )
        .select_related("autor")
        .order_by("-fecha", "-pk")
        .first()
    )


def con_detalle(reportes):
    """Carga confirmación, evidencias y devoluciones sin consultas por reporte.

    La confirmación se incorpora a la consulta del reporte: la restricción
    única por reporte evita duplicar filas. Las evidencias y devoluciones se
    precargan en consultas separadas para conservar su orden. Solo lee.
    """
    return reportes.annotate(
        confirmacion_tutor_id=F("confirmaciones_entidad__tutor_entidad_id"),
        confirmacion_fecha=F("confirmaciones_entidad__fecha"),
    ).prefetch_related(
        Prefetch(
            "evidencias", queryset=EvidenciaReporte.objects.order_by("version", "pk")
        ),
        Prefetch(
            "validaciones",
            queryset=Validacion.objects.filter(decision=Decision.DEVUELTO).order_by(
                "fecha", "pk"
            ),
            to_attr="devoluciones",
        ),
    )


def _autor_guardado(autor):
    """Devuelve la fila guardada del actor; el objeto del llamador no decide nada."""
    fila = None
    if getattr(autor, "pk", None):
        fila = Usuario.objects.filter(pk=autor.pk).only("rol", "is_active").first()
    if fila is None:
        raise ValidationError({"autor": [MENSAJE_AUTOR]})
    return fila


def _exigir_tutor(fila, practica_id):
    """Solo el tutor académico activo de esa práctica; el staff no evita la regla."""
    asignado = AsignacionTutor.objects.filter(
        practica_id=practica_id, tutor_academico_id=fila.pk, hasta__isnull=True
    ).exists()
    if not (fila.is_active and fila.rol == Usuario.Rol.TUTOR_ACADEMICO and asignado):
        raise ValidationError({"autor": [MENSAJE_TUTOR]})


def _exigir_estudiante(fila, practica_id):
    """Solo el estudiante activo de la propia práctica reenvía su reporte."""
    practica = Practica.objects.filter(pk=practica_id).only("estudiante_id").first()
    if not (
        fila.is_active
        and fila.rol == Usuario.Rol.ESTUDIANTE
        and practica is not None
        and practica.estudiante_id == fila.pk
    ):
        raise ValidationError({"autor": [MENSAJE_ESTUDIANTE]})


def _registrar_validacion(reporte, autor, decision, observacion=""):
    """Registra autor y fecha de la decisión sobre el reporte (RF-04, S4)."""
    validacion = Validacion(
        practica_id=reporte.practica_id,
        reporte=reporte,
        decision=decision,
        observacion=observacion,
        autor=autor,
    )
    validacion.full_clean()
    validacion.save()
    return validacion


def _reporte_bloqueado(reporte):
    """Relee el reporte con la fila bloqueada: manda su estado guardado."""
    if not getattr(reporte, "pk", None):
        raise ValidationError({"reporte": [MENSAJE_REPORTE]})
    return ReporteSemanal.objects.select_for_update().get(pk=reporte.pk)


def _exigir_practica_en_curso(practica_id):
    """CU-01 2b (spec.md:497): solo una práctica «en_curso» admite la acción.

    Se comprueba después del permiso y antes del estado del reporte, con la fila
    de la práctica bloqueada para que una suspensión concurrente no se cuele.
    """
    estado = (
        Practica.objects.select_for_update()
        .filter(pk=practica_id)
        .values_list("estado", flat=True)
        .first()
    )
    if estado != Practica.Estado.EN_CURSO:
        raise ValidationError(
            {"practica": [MENSAJE_PRACTICA_NO_EN_CURSO.format(estado=estado)]}
        )


def _exigir_en_revision(reporte):
    if reporte.estado != Estado.EN_REVISION:
        raise ValidationError(
            {"estado": [MENSAJE_ESTADO_REPORTE.format(estado=reporte.estado)]}
        )


def _decidir_evidencias(reporte):
    """Copia la decisión del tutor a las evidencias de la versión vigente (S7).

    Las versiones anteriores conservan su estado de revisión (data-model
    §Evidencia); un reporte sin evidencias no actualiza nada.
    """
    reporte.evidencias.filter(version=version_actual(reporte)).update(
        estado_revision=reporte.estado
    )


def _exigir_observacion(observacion):
    if not isinstance(observacion, str) or not observacion.strip():
        raise ValidationError({"observacion": [MENSAJE_OBSERVACION]})
    return observacion.strip()


def validar_reporte(*, reporte, autor):
    """Valida un reporte ``en_revision`` del tutor académico de esa práctica.

    Exige el actor guardado y el tutor activo asignado (clave «autor»), el reporte
    guardado (clave «reporte»), la práctica «en_curso» (clave «practica», CU-01
    2b) y que el estado sea «en_revision» (clave «estado»), en ese orden: primero
    el permiso, después el estado. Escribe la ``Validacion``
    con decisión «aprobado» —autor y fecha automáticos de RF-04— y deja la misma
    fila en «validado». No cambia el plan ni el estado de la práctica y no crea
    ninguna fila nueva. Devuelve el reporte bloqueado y actualizado.
    """
    fila = _autor_guardado(autor)
    with transaction.atomic():
        bloqueado = _reporte_bloqueado(reporte)
        _exigir_tutor(fila, bloqueado.practica_id)
        _exigir_practica_en_curso(bloqueado.practica_id)
        _exigir_en_revision(bloqueado)
        _registrar_validacion(bloqueado, fila, Decision.APROBADO)
        bloqueado.estado = Estado.VALIDADO
        bloqueado.save(update_fields=["estado"])
        _decidir_evidencias(bloqueado)
    return bloqueado


def devolver_reporte(*, reporte, autor, observacion):
    """Devuelve un reporte ``en_revision`` al estudiante para que lo corrija.

    Exige observación no vacía (S3/S6) y, como ``validar_reporte``, el tutor
    activo, la práctica «en_curso» (clave «practica») y el reporte «en_revision»;
    escribe la ``Validacion`` con decisión
    «devuelto» y esa observación, y marca la misma fila como «devuelto» (S8). No
    crea versiones ni filas: el reporte no tiene ``version`` (O1) y la semana de la
    práctica es única, así que la corrección es el reenvío de esa misma fila.
    Devuelve esa misma fila.
    """
    fila = _autor_guardado(autor)
    texto = _exigir_observacion(observacion)
    with transaction.atomic():
        bloqueado = _reporte_bloqueado(reporte)
        _exigir_tutor(fila, bloqueado.practica_id)
        _exigir_practica_en_curso(bloqueado.practica_id)
        _exigir_en_revision(bloqueado)
        _registrar_validacion(bloqueado, fila, Decision.DEVUELTO, texto)
        bloqueado.estado = Estado.DEVUELTO
        bloqueado.save(update_fields=["estado"])
        _decidir_evidencias(bloqueado)
    return bloqueado


def reenviar_reporte(*, reporte, autor, evidencias=(), guardadas=None):
    """Reenvía el reporte devuelto: «devuelto» -> «en_revision», misma fila.

    Solo el estudiante de la práctica (clave «autor»), con la práctica «en_curso»
    (clave «practica», CU-01 2b) y solo después de una devolución (clave
    «estado»); el reenvío no es una validación, así que no
    escribe ``Validacion``, no crea versiones y no renueva la fecha de registro.
    Sí vuelve a fijar ``ingreso_revision_en`` con el reloj del servidor, después
    de los chequeos y bajo el bloqueo de la fila, para que el plazo de revisión
    cuente desde este ingreso. Devuelve la fila bloqueada y actualizada.

    C-03 (D5, D1'): con ``evidencias`` (PDFs ya validados) los archivos se
    guardan como la entrega siguiente, ``version_actual + 1``, en filas nuevas de
    ``EvidenciaReporte``; la fila del reporte, sus evidencias anteriores y la
    ``Validacion`` de la devolución quedan intactas. Cada archivo escrito se
    registra en ``guardadas`` (``evidencias_atomicas``). Sin ``evidencias`` el
    reenvío es el legado y no escribe ninguna evidencia.
    """
    fila = _autor_guardado(autor)
    with transaction.atomic():
        bloqueado = _reporte_bloqueado(reporte)
        _exigir_estudiante(fila, bloqueado.practica_id)
        _exigir_practica_en_curso(bloqueado.practica_id)
        if bloqueado.estado != Estado.DEVUELTO:
            raise ValidationError(
                {"estado": [MENSAJE_REENVIO.format(estado=bloqueado.estado)]}
            )
        bloqueado.estado = Estado.EN_REVISION
        bloqueado.ingreso_revision_en = timezone.now()
        bloqueado.save(update_fields=["estado", "ingreso_revision_en"])
        if evidencias:
            guardar_evidencias(
                reporte=bloqueado,
                version=version_actual(bloqueado) + 1,
                autor=fila,
                archivos=evidencias,
                guardadas=guardadas,
            )
    return bloqueado
