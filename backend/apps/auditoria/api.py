"""Consulta de solo lectura del historial real de una práctica (#156, RF-10).

``GET /api/v1/practicas/{practica_id}/historial/`` proyecta los eventos que ya
existen en ``HistorialEstado``, ordenados por ``pk``. Solo el coordinador y el
director pueden consultarlo, dentro del alcance persistido de su carrera: otros
roles reciben 403 y una práctica ajena o inexistente recibe el mismo 404 para no
revelar su existencia. La vista no crea, completa ni reescribe movimientos y no
acepta ``X-Rol`` ni datos del prototipo.
"""

from drf_spectacular.utils import OpenApiResponse, extend_schema, inline_serializer
from rest_framework.exceptions import NotFound
from rest_framework.fields import BooleanField, CharField, DictField
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication

from apps.auditoria.models import HistorialEstado
from apps.auditoria.serializers import HistorialEstadoSerializer
from apps.seguridad.permissions import PermitirPracticaVisible, SinFilaEs401, rol_requerido
from apps.usuarios.models import Usuario
from apps.usuarios.permissions import practicas_visibles_para

MENSAJE_HISTORIAL = "Solo el coordinador y el director de la carrera pueden consultar el historial."


class HistorialPracticaView(SinFilaEs401, APIView):
    """Eventos persistidos de una práctica visible, en orden de inserción."""

    authentication_classes = (JWTAuthentication,)
    permission_classes = (
        rol_requerido(
            Usuario.Rol.COORDINADOR,
            Usuario.Rol.DIRECTOR,
            mensaje=MENSAJE_HISTORIAL,
        ),
        IsAuthenticated,
        PermitirPracticaVisible,
    )

    @extend_schema(
        summary="Consultar el historial de estados de una práctica",
        responses={
            200: inline_serializer(
                "HistorialPracticaEnvelope",
                fields={
                    "success": BooleanField(),
                    "message": CharField(),
                    "data": HistorialEstadoSerializer(many=True),
                    "errors": DictField(allow_null=True),
                    "meta": DictField(),
                },
            ),
            401: OpenApiResponse(
                description="Sin actor autenticado o cuenta inactiva (`no_autenticado`)."
            ),
            403: OpenApiResponse(
                description="El actor no es coordinador o director (`permiso_denegado`)."
            ),
            404: OpenApiResponse(
                description=(
                    "La práctica no existe o está fuera del alcance del actor; "
                    "la respuesta es idéntica en ambos casos (`no_encontrado`)."
                )
            ),
        },
    )
    def get(self, request, practica_id):
        practica = practicas_visibles_para(request.user).filter(pk=practica_id).first()
        if practica is None:
            raise NotFound()
        self.check_object_permissions(request, practica)
        eventos = (
            HistorialEstado.objects.filter(practica=practica)
            .select_related("autor")
            .order_by("pk")
        )
        return Response(HistorialEstadoSerializer(eventos, many=True).data)
