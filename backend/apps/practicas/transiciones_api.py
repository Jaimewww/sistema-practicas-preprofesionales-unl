"""Acciones públicas de suspensión, reanudación y cancelación (RF-13, S7-S9).

``POST /api/v1/practicas/{id}/suspension/``, ``/reanudacion/`` y
``/cancelacion/`` son adaptadores HTTP finos de ``cambiar_estado_practica``.
Cada ruta fija el destino en el servidor y exige el origen exacto sobre la fila
bloqueada dentro de la misma transacción, así que el cliente no elige ni el
estado ni otra arista: la reanudación no corre desde «asignada» ni «en revisión
final» aunque el servicio interno admita ``asignada → en_curso``, y el cierre
(``en_revision_final → cerrada``) no se expone porque sigue siendo mecanismo
interno de RF-09.

El actor es siempre el usuario autenticado del servidor; el rol ``coordinador``
y el alcance de carrera los resuelven ``apps.seguridad`` y
``practicas_visibles_para`` (T019), no la vista. Una práctica de otra carrera y
una inexistente responden el mismo 404 antes de leer el cuerpo. El cuerpo es un
objeto JSON con la única clave ``motivo``: suspender y cancelar exigen un motivo
no vacío (lo decide el servicio) y reanudar no. Los rechazos no escriben estado
ni historial, y una clave de dominio no prevista falla cerrado sin publicarla.
"""

from collections.abc import Callable, Mapping
from typing import Any, NoReturn, cast

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from drf_spectacular.utils import OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import serializers, status
from rest_framework.exceptions import APIException, NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.settings import api_settings
from rest_framework.views import APIView

from apps.practicas.models import Practica
from apps.practicas.services import (
    MENSAJE_COORDINADOR,
    MENSAJE_MOTIVO_TEXTO,
    MENSAJE_TRANSICION,
    cambiar_estado_practica,
)
from apps.seguridad.permissions import SinFilaEs401, rol_requerido
from apps.usuarios.models import Usuario
from apps.usuarios.permissions import practicas_visibles_para

# El cuerpo solo aporta el motivo: el estado destino lo fija cada ruta.
MENSAJE_CUERPO = "El cuerpo debe ser un objeto JSON."
MENSAJE_CAMPO_NO_ADMITIDO = (
    "Campo no admitido: la transición solo envía «motivo»."
)


class TransicionPracticaSerializer(serializers.Serializer):
    """Entrada estricta: un objeto JSON con la única clave opcional ``motivo``.

    Rechaza con 400 los cuerpos que no son objeto y cualquier clave distinta de
    ``motivo``, incluidas las que fija el servidor (``estado``, ``autor``, ``id``)
    y la práctica del path: el cliente nunca elige a qué fila ni a qué estado
    escribe. El motivo se recorta con el comportamiento estándar de ``CharField``
    y el servicio decide si es obligatorio para la transición.
    """

    motivo = serializers.CharField(required=False, allow_blank=True)

    def to_internal_value(self, data: object) -> dict:
        """Acepta solo un objeto JSON con la clave ``motivo``.

        ``data`` es el cuerpo crudo: puede ser una lista, un texto o un número, y
        por eso entra como ``object`` y se estrecha acá.
        """
        if not isinstance(data, Mapping):
            raise serializers.ValidationError(
                {str(api_settings.NON_FIELD_ERRORS_KEY): [MENSAJE_CUERPO]}
            )
        sobrantes = sorted(set(data) - set(self.fields))
        if sobrantes:
            raise serializers.ValidationError(
                {campo: [MENSAJE_CAMPO_NO_ADMITIDO] for campo in sobrantes}
            )
        # ``CharField`` convertiría un número a texto; el contrato pide texto.
        motivo = data.get("motivo")
        if motivo is not None and not isinstance(motivo, str):
            raise serializers.ValidationError({"motivo": [MENSAJE_MOTIVO_TEXTO]})
        return super().to_internal_value(data)

    def motivo_declarado(self) -> str:
        """El motivo ya validado y recortado; ausente equivale a cadena vacía.

        DRF no declara el tipo de ``validated_data``: el ``cast`` documenta el
        valor dinámico que ya validó el campo y evita tipar de más.
        """
        datos = cast("dict[str, Any]", self.validated_data)
        return cast("str", datos.get("motivo", ""))


class PracticaTransicionadaSerializer(serializers.Serializer):
    """Respuesta: la práctica tocada y su estado nuevo con la etiqueta visible."""

    id = serializers.IntegerField(read_only=True)
    # No registrar otro enum «estado» en OpenAPI: cambiaría el nombre del
    # componente publicado de PracticaCard. La acción fija el destino.
    estado = serializers.CharField(
        read_only=True,
        help_text="Estado resultante: suspendida, en_curso o cancelada, según la acción.",
    )
    estado_display = serializers.CharField(source="get_estado_display", read_only=True)


class TransicionInvalida(APIException):
    """El origen guardado no es el que exige esa acción: 409 sin escribir."""

    status_code = status.HTTP_409_CONFLICT
    default_detail = "Transición no permitida."
    default_code = "transicion_invalida"


class TransicionSinTraduccion(APIException):
    """Clave de dominio no prevista: 500 de fallo cerrado, sin su mensaje."""

    status_code = status.HTTP_500_INTERNAL_SERVER_ERROR
    default_detail = "Ocurrió un error inesperado."
    default_code = "error_interno"


CLAVES_DE_TRANSICION = frozenset({"practica", "estado", "motivo", "autor"})


def _traducir_transicion(error) -> NoReturn:
    """Traduce el ``ValidationError`` del dominio por claves, nunca por su texto.

    ``estado`` es el 409 de una arista que el servicio ya no acepta (defensa ante
    una carrera), ``motivo`` el 400 de entrada, ``autor`` el 403 del permiso que
    revalida el servicio y ``practica`` el 404 de una fila desaparecida. Cualquier
    otra clave es un cambio de dominio no previsto: falla cerrado con el 500 del
    contrato y sin publicar el mensaje del dominio.
    """
    mensajes = error.message_dict
    if set(mensajes) - CLAVES_DE_TRANSICION:
        raise TransicionSinTraduccion() from None
    if "estado" in mensajes:
        raise TransicionInvalida(mensajes["estado"][0]) from None
    if "motivo" in mensajes:
        raise serializers.ValidationError({"motivo": mensajes["motivo"]}) from None
    if "autor" in mensajes:
        raise PermissionDenied(mensajes["autor"][0]) from None
    if "practica" in mensajes:
        raise NotFound(mensajes["practica"][0]) from None
    raise TransicionSinTraduccion() from None


RESPUESTAS = {
    200: PracticaTransicionadaSerializer,
    400: OpenApiResponse(
        description=(
            "Validación de la entrada: cuerpo que no es objeto, clave distinta "
            "de «motivo», motivo que no es texto o motivo ausente o vacío al "
            "suspender o cancelar."
        )
    ),
    401: OpenApiResponse(
        description="Sin actor autenticado o cuenta inactiva (`no_autenticado`)."
    ),
    403: OpenApiResponse(
        description=(
            "El actor no es coordinador (`permiso_denegado`); se comprueba antes "
            "que la práctica y que el cuerpo."
        )
    ),
    404: OpenApiResponse(
        description=(
            "La práctica no existe o está fuera del alcance del actor "
            "(`no_encontrado`); ambos casos responden igual."
        )
    ),
    409: OpenApiResponse(
        description=(
            "El origen guardado no es el que exige la acción "
            "(`transicion_invalida`); no se escribe estado ni historial."
        )
    ),
}


class TransicionPracticaView(SinFilaEs401, APIView):
    """Base de las tres acciones: destino fijo y origen exacto bajo bloqueo.

    El rol se comprueba en ``initial()``, antes de la fila y del cuerpo. La
    práctica se busca con ``practicas_visibles_para`` **y** se bloquea dentro de
    la misma transacción en la que se comprueba el origen y se delega la escritura
    en ``cambiar_estado_practica``: una arista distinta no puede colarse entre la
    lectura y la escritura. El servicio sigue siendo el único que escribe la
    práctica y su ``HistorialEstado``.
    """

    permission_classes = (
        rol_requerido(Usuario.Rol.COORDINADOR, mensaje=MENSAJE_COORDINADOR),
    )
    origen = ""
    destino = ""

    def permission_denied(self, request, message=None, code=None) -> NoReturn:
        """Declara el ``NoReturn`` de ``APIView`` y delega la regla en el mixin.

        ``SinFilaEs401.permission_denied`` siempre termina lanzando —``401`` para
        una cuenta sin fila vigente y, si no, el ``PermissionDenied`` de DRF—,
        pero al ser una clase plana el checker infiere ``None`` y la mezcla con
        ``APIView`` (que declara ``NoReturn``) queda incompatible. El ``cast``
        documenta esa invariante; la regla sigue viviendo en ``apps.seguridad`` y
        no se reimplementa acá.
        """
        denegar = cast("Callable[..., NoReturn]", SinFilaEs401.permission_denied)
        denegar(self, request, message=message, code=code)

    def post(self, request, practica_id):
        with transaction.atomic():
            bloqueada = (
                practicas_visibles_para(request.user)
                .filter(pk=practica_id)
                .select_for_update()
                .first()
            )
            if bloqueada is None:
                raise NotFound()
            entrada = cast(
                TransicionPracticaSerializer,
                TransicionPracticaSerializer(data=request.data),
            )
            entrada.is_valid(raise_exception=True)
            if bloqueada.estado != self.origen:
                raise TransicionInvalida(
                    MENSAJE_TRANSICION.format(
                        origen=bloqueada.estado, destino=self.destino
                    )
                )
            try:
                practica = cambiar_estado_practica(
                    practica=bloqueada,
                    nuevo_estado=self.destino,
                    autor=request.user,
                    motivo=entrada.motivo_declarado(),
                )
            except DjangoValidationError as error:
                _traducir_transicion(error)
        return Response(PracticaTransicionadaSerializer(practica).data)


@extend_schema_view(
    post=extend_schema(
        summary="Suspender una práctica",
        description=(
            "Acción del coordinador de la carrera: solo ``en_curso`` → "
            "``suspendida`` y con motivo no vacío. Otra práctica o de otra carrera "
            "responde el mismo 404; un origen distinto, 409 `transicion_invalida`."
        ),
        request=TransicionPracticaSerializer,
        responses=RESPUESTAS,
    )
)
class SuspenderPracticaView(TransicionPracticaView):
    """``POST /api/v1/practicas/{id}/suspension/``: en curso → suspendida."""

    origen = Practica.Estado.EN_CURSO
    destino = Practica.Estado.SUSPENDIDA


@extend_schema_view(
    post=extend_schema(
        summary="Reanudar una práctica suspendida",
        description=(
            "Acción del coordinador de la carrera: solo ``suspendida`` → "
            "``en_curso``, sin motivo obligatorio. No reanuda desde ``asignada`` ni "
            "``en_revision_final`` aunque el servicio interno admita esa arista."
        ),
        request=TransicionPracticaSerializer,
        responses=RESPUESTAS,
    )
)
class ReanudarPracticaView(TransicionPracticaView):
    """``POST /api/v1/practicas/{id}/reanudacion/``: suspendida → en curso."""

    origen = Practica.Estado.SUSPENDIDA
    destino = Practica.Estado.EN_CURSO


@extend_schema_view(
    post=extend_schema(
        summary="Cancelar una práctica suspendida",
        description=(
            "Acción del coordinador de la carrera: solo ``suspendida`` → "
            "``cancelada`` y con motivo no vacío. No expone el cierre."
        ),
        request=TransicionPracticaSerializer,
        responses=RESPUESTAS,
    )
)
class CancelarPracticaView(TransicionPracticaView):
    """``POST /api/v1/practicas/{id}/cancelacion/``: suspendida → cancelada."""

    origen = Practica.Estado.SUSPENDIDA
    destino = Practica.Estado.CANCELADA
