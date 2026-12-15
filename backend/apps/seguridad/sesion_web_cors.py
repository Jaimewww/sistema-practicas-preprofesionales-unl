"""CORS con credenciales solo para las rutas de sesión del navegador (S2, T2).

``CorsMiddleware`` decide todo el CORS de la API; esta subclase delega en él sin
cambiar ninguna respuesta existente y, después, agrega
``Access-Control-Allow-Credentials: true`` y ``X-PPP-Session`` a la lista de
cabeceras permitidas **solo** cuando la petición es de una de las tres rutas de
sesión y el middleware original ya devolvió el ``Origin`` exacto permitido
(incluido el preflight, que también pasa por aquí). En cualquier otra ruta, o
con un origen ajeno, la respuesta queda igual que la del middleware original: no
se enciende ``CORS_ALLOW_CREDENTIALS`` global ni se tocan las cabeceras globales.
"""

from corsheaders.middleware import CorsMiddleware
from django.http import HttpRequest, HttpResponseBase

RUTAS_SESION = frozenset(
    {
        "/api/v1/auth/session/",
        "/api/v1/auth/session/refresh/",
        "/api/v1/auth/session/logout/",
    }
)
CABECERA_SESION = "X-PPP-Session"


class SesionWebCorsMiddleware(CorsMiddleware):
    """Extiende el CORS existente solo en las rutas de sesión ya permitidas."""

    def add_response_headers(
        self, request: HttpRequest, response: HttpResponseBase
    ) -> HttpResponseBase:
        respuesta = super().add_response_headers(request, response)
        if request.path_info not in RUTAS_SESION:
            return respuesta
        origen = request.headers.get("Origin")
        if not origen:
            return respuesta
        # Solo si el algoritmo original ya permitió este Origin exacto: nunca se
        # habilita un origen ajeno ni se duplica el eco del Origin.
        if respuesta.headers.get("Access-Control-Allow-Origin") != origen:
            return respuesta
        respuesta["Access-Control-Allow-Credentials"] = "true"
        if request.method == "OPTIONS":
            permitidas = [
                cabecera.strip()
                for cabecera in respuesta.get(
                    "Access-Control-Allow-Headers", ""
                ).split(",")
                if cabecera.strip()
            ]
            if CABECERA_SESION.lower() not in {
                cabecera.lower() for cabecera in permitidas
            }:
                permitidas.append(CABECERA_SESION)
            respuesta["Access-Control-Allow-Headers"] = ", ".join(permitidas)
        return respuesta
