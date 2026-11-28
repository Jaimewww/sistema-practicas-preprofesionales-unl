"""Consulta de solo lectura del historial real de una práctica (#156, RF-10).

``GET /api/v1/practicas/{practica_id}/historial/`` proyecta los eventos que ya
existen en ``HistorialEstado``, ordenados por ``pk``. La práctica se busca dentro
del alcance persistido del actor: una ajena y una inexistente reciben el mismo
404 para no revelar su existencia. La vista no crea, completa ni reescribe
movimientos y no acepta ``X-Rol`` ni datos del prototipo.
"""

from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication

from apps.auditoria.models import HistorialEstado
from apps.auditoria.serializers import HistorialEstadoSerializer
from apps.seguridad.permissions import PermitirPracticaVisible, SinFilaEs401
from apps.usuarios.permissions import practicas_visibles_para


class HistorialPracticaView(SinFilaEs401, APIView):
    """Eventos persistidos de una práctica visible, en orden de inserción."""

    authentication_classes = (JWTAuthentication,)
    permission_classes = (IsAuthenticated, PermitirPracticaVisible)

    @extend_schema(
        summary="Consultar el historial de estados de una práctica",
        responses={
            200: HistorialEstadoSerializer(many=True),
            401: OpenApiResponse(
                description="Sin actor autenticado o cuenta inactiva (`no_autenticado`)."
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
