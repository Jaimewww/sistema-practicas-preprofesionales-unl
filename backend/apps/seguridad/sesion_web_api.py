"""Sesión web persistente para el navegador (S2, T2; variante web de ADR 0011).

Tres rutas aditivas: ``/api/v1/auth/session/`` (login), ``/session/refresh/`` y
``/session/logout/``. El refresh nunca viaja en el cuerpo: se guarda en la cookie
``ppp_refresh``, ``HttpOnly``, ``SameSite=Lax``, host-only y acotada a
``/api/v1/auth/session/``; el access sigue saliendo en ``data.access``.

El login hereda de la vista JWT existente —mismo serializador, mismo
``AllowAny`` y el mismo tope de intentos por scope ``auth``— y la renovación usa
el serializador de ``simplejwt``, así que la rotación y la lista de bloqueo no se
reimplementan. Las rutas del cuerpo JWT (``/api/v1/auth/token/`` y su refresh)
no se tocan.

La cookie solo se mueve si el ``Origin`` es exactamente uno de los permitidos
(``CORS_ALLOWED_ORIGINS`` o el propio origen ya validado de la petición) y llega
``X-PPP-Session: 1``. Esa comprobación corre antes de consumir credenciales o
escribir la cookie: un rechazo es 403 y no cambia la sesión. El borrado es
idempotente y usa el mismo ``Path`` host-only; una renovación rechazada nunca
borra la cookie que otra respuesta pudo rotar.
"""

from django.conf import settings
from django.contrib.auth import get_user_model
from django.http import HttpRequest, HttpResponse
from drf_spectacular.utils import OpenApiResponse, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.settings import api_settings as jwt_settings

from apps.seguridad.api import (
    CrearRefreshToken,
    TokenObtainEnvelopeView,
    TokenRefreshEnvelopeView,
)
from apps.seguridad.serializers import CredencialesSerializer

COOKIE = "ppp_refresh"
RUTA_COOKIE = "/api/v1/auth/session/"
CABECERA_SESION = "X-PPP-Session"
MENSAJE_CONTEXTO = "Origen o cabecera de navegador no permitidos."
# Únicos nombres de host que cuentan como "local": la cookie pierde ``Secure``
# solo con DEBUG encendido y HTTP por loopback, nunca en un despliegue real.
HOSTS_LOOPBACK = frozenset({"localhost", "127.0.0.1", "::1"})

AccesoNavegador = inline_serializer(
    name="AccesoNavegador",
    fields={"access": serializers.CharField(read_only=True)},
)


def _nombre_de_host(request: HttpRequest) -> str:
    """Host de la petición sin el puerto; soporta la forma IPv6 entre corchetes."""
    host = request.get_host().strip()
    if host.startswith("[") and "]" in host:
        return host[1 : host.index("]")]
    return host.rsplit(":", 1)[0]


def _origen_propio(request: HttpRequest) -> str:
    """Origen de esta misma petición; ``get_host`` ya validó el ``Host``."""
    return f"{request.scheme}://{request.get_host()}"


def _origenes_permitidos(request: HttpRequest) -> set[str]:
    configurados = getattr(settings, "CORS_ALLOWED_ORIGINS", ())
    permitidos = {
        origen.rstrip("/") for origen in configurados if isinstance(origen, str)
    }
    permitidos.add(_origen_propio(request).rstrip("/"))
    return permitidos


def exigir_contexto_navegador(request: HttpRequest) -> None:
    """403 antes de consumir credenciales o tocar la cookie.

    El ``Origin`` se compara completo, nunca por subcadena ni con comodines. El
    propio origen de la petición cuenta porque el despliegue puede servir el
    frontend y la API bajo el mismo host.
    """
    origen = request.headers.get("Origin", "")
    cabecera = request.headers.get(CABECERA_SESION, "")
    if cabecera != "1" or origen not in _origenes_permitidos(request):
        raise PermissionDenied(MENSAJE_CONTEXTO)


def _cookie_segura(request: HttpRequest) -> bool:
    """``Secure`` salvo DEBUG local por loopback HTTP (desarrollo con ``ng serve``)."""
    if not settings.DEBUG or request.is_secure():
        return True
    return _nombre_de_host(request) not in HOSTS_LOOPBACK


def _escribir_cookie(
    respuesta: HttpResponse,
    request: HttpRequest,
    valor: str,
    *,
    max_age: int,
    expires: str | None = None,
) -> None:
    respuesta.set_cookie(
        COOKIE,
        valor,
        max_age=max_age,
        expires=expires,
        path=RUTA_COOKIE,
        httponly=True,
        samesite="Lax",
        secure=_cookie_segura(request),
    )


def poner_cookie(
    respuesta: HttpResponse, request: HttpRequest, refresh: str
) -> None:
    duracion = int(jwt_settings.REFRESH_TOKEN_LIFETIME.total_seconds())
    _escribir_cookie(respuesta, request, refresh, max_age=duracion)


def borrar_cookie(respuesta: HttpResponse, request: HttpRequest) -> None:
    """Borra la cookie host-only conservando su ruta y sus banderas."""
    _escribir_cookie(
        respuesta, request, "", max_age=0, expires="Thu, 01 Jan 1970 00:00:00 GMT"
    )


def sin_cache(respuesta: HttpResponse) -> None:
    respuesta["Cache-Control"] = "no-store"


class SesionWebLoginView(TokenObtainEnvelopeView):
    """``POST /api/v1/auth/session/``: credenciales -> access y cookie de refresh."""

    @extend_schema(
        summary="Iniciar la sesión del navegador (refresh en cookie HttpOnly)",
        description=(
            "Responde solo ``data.access`` sin caché y deja el refresh en la cookie "
            "host-only ``ppp_refresh`` (HttpOnly, SameSite=Lax). Exige el Origin "
            "permitido y la cabecera ``X-PPP-Session: 1``; sin ellos responde 403 y "
            "no inicia sesión."
        ),
        request=CredencialesSerializer,
        responses={
            200: OpenApiResponse(
                response=AccesoNavegador,
                description="Access en el cuerpo; refresh en la cookie rotada.",
            ),
            401: OpenApiResponse(
                description="Credenciales inválidas; el envelope no distingue la causa."
            ),
            403: OpenApiResponse(
                description="Origin o cabecera de navegador no permitidos; sin sesión."
            ),
            429: OpenApiResponse(
                description=(
                    "Más de 5 intentos por minuto desde el mismo origen "
                    "(`demasiadas_solicitudes`); comparte el scope `auth` del login."
                )
            ),
        },
    )
    def post(self, request, *args, **kwargs):
        exigir_contexto_navegador(request)
        respuesta = super().post(request, *args, **kwargs)
        datos = dict(respuesta.data)
        refresh = datos.pop("refresh")
        respuesta.data = datos
        poner_cookie(respuesta, request, str(refresh))
        sin_cache(respuesta)
        return respuesta


class SesionWebRefreshView(TokenRefreshEnvelopeView):
    """``POST /api/v1/auth/session/refresh/``: cookie -> access y cookie rotada."""

    @extend_schema(
        summary="Renovar la sesión del navegador (rota la cookie de refresh)",
        description=(
            "Lee el refresh de la cookie, no del cuerpo. Responde solo "
            "``data.access`` sin caché y sustituye la cookie por la rotada; el "
            "refresh anterior queda en la lista de bloqueo. Un rechazo (cookie "
            "ausente, vencida, revocada u Origin/cabecera no permitidos) no borra "
            "la cookie, porque otra respuesta pudo rotarla."
        ),
        request=None,
        responses={
            200: OpenApiResponse(
                response=AccesoNavegador,
                description="Access nuevo en el cuerpo; refresh nuevo en la cookie.",
            ),
            401: OpenApiResponse(
                description="Cookie ausente, inválida, vencida o ya revocada."
            ),
            403: OpenApiResponse(
                description="Origin o cabecera de navegador no permitidos; sin cambios."
            ),
        },
    )
    def post(self, request, *args, **kwargs):
        exigir_contexto_navegador(request)
        crudo = request.COOKIES.get(COOKIE)
        if not crudo:
            raise AuthenticationFailed()
        try:
            serializador = self.get_serializer(data={"refresh": crudo})
            serializador.is_valid(raise_exception=True)
        except TokenError as error:
            raise InvalidToken(error.args[0]) from None
        except get_user_model().DoesNotExist:
            # Una cuenta borrada no filtra la causa (misma regla que el refresh JWT).
            raise AuthenticationFailed() from None
        datos = serializador.validated_data
        respuesta = Response({"access": datos["access"]})
        if datos.get("refresh"):
            poner_cookie(respuesta, request, str(datos["refresh"]))
        sin_cache(respuesta)
        return respuesta


class SesionWebLogoutView(APIView):
    """``POST /api/v1/auth/session/logout/``: revoca la cookie y la borra siempre."""

    authentication_classes = ()

    def get_permissions(self) -> list[BasePermission]:
        """``AllowAny``: el refresco de la cookie ES la credencial de esta ruta."""
        return [AllowAny()]

    @extend_schema(
        summary="Cerrar la sesión del navegador (revoca y borra la cookie)",
        description=(
            "Revoca el refresh de la cookie si sigue vigente y siempre responde "
            "200 con ``data`` nulo y una cookie ``ppp_refresh`` vacía (mismo Path "
            "host-only), así que repetirlo es idempotente. Exige el Origin "
            "permitido y la cabecera ``X-PPP-Session: 1``; sin ellos responde 403 "
            "y no revoca ni borra nada."
        ),
        request=None,
        responses={
            200: OpenApiResponse(
                description="Sesión cerrada (o ya cerrada); data null y cookie limpia."
            ),
            403: OpenApiResponse(
                description="Origin o cabecera de navegador no permitidos; sin cambios."
            ),
        },
    )
    def post(self, request):
        exigir_contexto_navegador(request)
        crudo = request.COOKIES.get(COOKIE)
        if crudo:
            try:
                CrearRefreshToken(crudo).blacklist()
            except (TokenError, get_user_model().DoesNotExist):
                # Un token inválido o de una cuenta borrada ya no autentica: la
                # cookie se limpia igual y no se revela la causa.
                pass
        respuesta = Response(None)
        borrar_cookie(respuesta, request)
        sin_cache(respuesta)
        return respuesta
