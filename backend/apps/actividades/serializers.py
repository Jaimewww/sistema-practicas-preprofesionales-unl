"""Serializers del plan de actividades para la API (S8).

``PlanActividadesSerializer`` es la salida: la versión del plan con su estado y,
si el tutor ya decidió, la observación y la fecha de esa ``Validacion`` (el plan
no guarda fechas propias). ``EnvioPlanSerializer`` es la entrada del estudiante:
exactamente ``contenido``; un cuerpo que no es objeto o un campo de más (``version``,
``estado``…, que decide el servicio) es un 400, nunca se ignora.
"""

from collections.abc import Mapping
from typing import cast

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.settings import api_settings

from apps.actividades.models import (
    MENSAJE_PORCENTAJE_RANGO,
    PORCENTAJE_MAXIMO,
    PORCENTAJE_MINIMO,
    EvaluacionFinal,
)

MENSAJE_CUERPO_PLAN = "El cuerpo debe ser un objeto JSON con «contenido»."
MENSAJE_CAMPO_NO_ADMITIDO = "Campo no admitido: el plan solo envía «contenido»."
MENSAJE_CAMPO_NO_ADMITIDO_DEVOLVER = (
    "Campo no admitido: la devolución solo envía «observacion»."
)
MENSAJE_CONTENIDO = "El contenido del plan es obligatorio y no puede estar vacío."
MENSAJE_CUERPO_EVALUACION = "El cuerpo debe ser un objeto JSON con «porcentaje»."
MENSAJE_CAMPO_NO_ADMITIDO_EVALUACION = (
    "Campo no admitido: la evaluación final solo envía «porcentaje»."
)
MENSAJE_PORCENTAJE_REQUERIDO = (
    "El porcentaje de desempeño es obligatorio y debe estar entre 0 y 100."
)
MENSAJE_PORCENTAJE_DECIMALES = (
    "El porcentaje de desempeño admite como máximo dos decimales."
)


def ultima_validacion(plan):
    """La decisión más reciente del plan, o ``None``; usa el prefetch si lo hay."""
    validaciones = list(plan.validaciones.all())
    if not validaciones:
        return None
    return max(validaciones, key=lambda validacion: (validacion.fecha, validacion.pk))


# Es un ``Serializer`` explícito y no un ``ModelSerializer`` por la misma razón que
# ``ReporteSemanalSerializer``: el ``Meta`` anidado de ``ModelSerializer`` solo
# existe en los stubs de DRF y el checker lo trata como un reemplazo
# incompatible. Los campos replican la proyección del ``ModelSerializer``
# original; la lectura y el OpenAPI no cambian.
class PlanActividadesSerializer(serializers.Serializer):
    """Versión del plan y su última decisión; todo de solo lectura."""

    id = serializers.IntegerField(read_only=True)
    practica_id = serializers.IntegerField(read_only=True)
    version = serializers.IntegerField(read_only=True)
    contenido = serializers.CharField(read_only=True)
    estado = serializers.CharField(read_only=True)
    observacion = serializers.SerializerMethodField()
    fecha_validacion = serializers.SerializerMethodField()

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_observacion(self, plan):
        validacion = ultima_validacion(plan)
        return None if validacion is None else validacion.observacion

    @extend_schema_field(OpenApiTypes.DATETIME)
    def get_fecha_validacion(self, plan):
        validacion = ultima_validacion(plan)
        if validacion is None:
            return None
        return serializers.DateTimeField().to_representation(validacion.fecha)


class EnvioPlanSerializer(serializers.Serializer):
    """Entrada de ``POST …/plan/``: solo ``contenido``, texto no vacío."""

    contenido = serializers.CharField(
        error_messages={
            clave: MENSAJE_CONTENIDO for clave in ("required", "blank", "null", "invalid")
        }
    )

    def to_internal_value(self, data):
        if not isinstance(data, Mapping):
            raise serializers.ValidationError(
                {cast(str, api_settings.NON_FIELD_ERRORS_KEY): [MENSAJE_CUERPO_PLAN]}
            )
        sobrantes = sorted(set(data) - set(self.fields))
        if sobrantes:
            raise serializers.ValidationError(
                {campo: [MENSAJE_CAMPO_NO_ADMITIDO] for campo in sobrantes}
            )
        return super().to_internal_value(data)


class EvaluacionFinalSerializer(serializers.Serializer):
    """DTO de salida de ``POST /api/v1/practicas/{id}/evaluacion/`` (RF-17, C-11)."""

    id = serializers.IntegerField(read_only=True)
    practica_id = serializers.IntegerField(read_only=True)
    porcentaje = serializers.DecimalField(
        max_digits=5, decimal_places=2, read_only=True
    )
    resultado = serializers.ChoiceField(
        choices=EvaluacionFinal.Resultado.choices, read_only=True
    )
    autor_id = serializers.IntegerField(read_only=True)
    fecha = serializers.DateTimeField(read_only=True)


class RegistrarEvaluacionFinalSerializer(serializers.Serializer):
    """Entrada estricta de ``POST /api/v1/practicas/{id}/evaluacion/`` (C-11).

    El único campo autorizado es ``porcentaje`` (0 a 100, hasta dos decimales).
    Cualquier otro campo (``resultado``, ``autor``, ``autor_id``, ``fecha``,
    ``practica_id``) se rechaza con 400 y nunca se ignora.
    """

    porcentaje = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=PORCENTAJE_MINIMO,
        max_value=PORCENTAJE_MAXIMO,
        error_messages={
            "required": MENSAJE_PORCENTAJE_REQUERIDO,
            "null": MENSAJE_PORCENTAJE_REQUERIDO,
            "invalid": MENSAJE_PORCENTAJE_REQUERIDO,
            "min_value": MENSAJE_PORCENTAJE_RANGO,
            "max_value": MENSAJE_PORCENTAJE_RANGO,
            "max_digits": MENSAJE_PORCENTAJE_RANGO,
            "max_whole_digits": MENSAJE_PORCENTAJE_RANGO,
            "max_decimal_places": MENSAJE_PORCENTAJE_DECIMALES,
        },
    )

    def to_internal_value(self, data):
        if not isinstance(data, Mapping):
            raise serializers.ValidationError(
                {
                    cast(str, api_settings.NON_FIELD_ERRORS_KEY): [
                        MENSAJE_CUERPO_EVALUACION
                    ]
                }
            )
        sobrantes = sorted(set(data) - set(self.fields))
        if sobrantes:
            raise serializers.ValidationError(
                {
                    campo: [MENSAJE_CAMPO_NO_ADMITIDO_EVALUACION]
                    for campo in sobrantes
                }
            )
        if isinstance(data.get("porcentaje"), bool):
            raise serializers.ValidationError(
                {"porcentaje": [MENSAJE_PORCENTAJE_REQUERIDO]}
            )
        return super().to_internal_value(data)
