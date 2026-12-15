"""Sesión web persistente para el navegador (S2, T2).

El navegador no guarda tokens: ``POST /api/v1/auth/session/`` deja el refresh en
una cookie ``HttpOnly`` y responde solo el access; ``/session/refresh/`` renueva
la cookie y ``/session/logout/`` la revoca. Son rutas aditivas: el login y el
refresh JWT del cuerpo (``/api/v1/auth/token/``) no cambian y nunca escriben
cookies. Las tres rutas que mueven la cookie exigen el ``Origin`` exacto del
frontend y la cabecera ``X-PPP-Session: 1``; sin ellos responden 403 sin tocar el
estado de la sesión. Un rechazo de renovación no borra una cookie que otra
respuesta pudo rotar.

Las credenciales públicas de la fixture son ``email`` + ``password`` (S4): la
sesión web reutiliza el mismo serializador de login y rechaza ``username`` como
credencial. ``username`` sigue siendo solo la identidad interna de Django en la
fila sintética.
"""

from collections.abc import Callable
from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.usuarios.models import Usuario

SESION = "/api/v1/auth/session/"
RENOVACION = "/api/v1/auth/session/refresh/"
CIERRE = "/api/v1/auth/session/logout/"
TOKEN = "/api/v1/auth/token/"
REFRESCO = "/api/v1/auth/token/refresh/"

ORIGEN = "http://localhost:4200"
ORIGEN_AJENO = "http://evil.example"
COOKIE = "ppp_refresh"
CONTEXTO = {"HTTP_ORIGIN": ORIGEN, "HTTP_X_PPP_SESSION": "1"}
CLAVE = "Clave-Segura-2026"
IDENTIFICADOR = "estudiante1"
CORREO = f"{IDENTIFICADOR}@example.com"
CREDENCIALES = {"email": CORREO, "password": CLAVE}
CLAVES_ENVELOPE = {"success", "message", "data", "errors", "meta"}

# Variantes que un navegador ajeno o una página hostil podrían enviar: cada una
# se rechaza con 403 y sin mover la sesión.
CONTEXTOS_RECHAZADOS = {
    "sin-origen": {"HTTP_ORIGIN": None},
    "origen-ajeno": {"HTTP_ORIGIN": ORIGEN_AJENO},
    "otro-puerto": {"HTTP_ORIGIN": "http://localhost:4300"},
    "sin-cabecera": {"HTTP_X_PPP_SESSION": None},
    "cabecera-apagada": {"HTTP_X_PPP_SESSION": "0"},
}


class SesionWebBase:
    """Fixture de un usuario sintético y las ayudas HTTP de la sesión web."""

    cliente: APIClient
    usuario: Usuario

    addCleanup: Callable[..., None]
    assertEqual: Callable[..., None]
    assertIn: Callable[..., None]
    assertIs: Callable[..., None]
    assertIsNone: Callable[..., None]
    assertNotEqual: Callable[..., None]
    assertNotIn: Callable[..., None]
    assertTrue: Callable[..., None]

    def setUp(self):
        # El login del navegador comparte el tope de intentos del login legacy.
        cache.clear()
        self.addCleanup(cache.clear)
        self.usuario = Usuario.objects.create_user(
            username=IDENTIFICADOR,
            nombre="Estudiante Uno",
            email=CORREO,
            rol=Usuario.Rol.ESTUDIANTE,
            password=CLAVE,
        )
        self.cliente = APIClient()

    def contexto(self, **cambios):
        """Cabeceras del navegador; un valor ``None`` quita la cabecera."""
        valores = {**CONTEXTO, **cambios}
        return {
            clave: valor for clave, valor in valores.items() if valor is not None
        }

    def enviar(self, ruta, datos=None, cliente=None, **cambios):
        return (cliente or self.cliente).post(
            ruta, datos, format="json", **self.contexto(**cambios)
        )

    def con_cookie(self, valor):
        cliente = APIClient()
        cliente.cookies[COOKIE] = valor
        return cliente

    def iniciar_sesion(self):
        respuesta = self.enviar(SESION, CREDENCIALES)
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        return respuesta

    def cookie(self, respuesta):
        self.assertIn(COOKIE, respuesta.cookies, respuesta.content)
        return respuesta.cookies[COOKIE]

    def assertAcceso(self, respuesta, estado=200):
        """Login/refresh del navegador: solo access, sin caché, con envelope."""
        self.assertEqual(respuesta.status_code, estado, respuesta.content)
        cuerpo = respuesta.json()
        self.assertEqual(set(cuerpo), CLAVES_ENVELOPE)
        self.assertIs(cuerpo["success"], True)
        self.assertEqual(set(cuerpo["data"]), {"access"})
        self.assertTrue(cuerpo["data"]["access"])
        self.assertIn("no-store", respuesta.get("Cache-Control", ""))
        return cuerpo

    def assertCookie(self, respuesta, seguro=None):
        """Cookie del refresh: HttpOnly, Lax, host-only, atada a las rutas.

        ``seguro`` solo se comprueba cuando el caso lo pide: fuera de las pruebas
        dedicadas al flag, el valor depende del host y no es lo que se está
        fijando.
        """
        morsel = self.cookie(respuesta)
        self.assertTrue(morsel.value)
        self.assertEqual(morsel["path"], "/api/v1/auth/session/")
        self.assertEqual(morsel["domain"], "")
        self.assertTrue(morsel["httponly"])
        self.assertEqual(morsel["samesite"].lower(), "lax")
        if seguro is not None:
            self.assertIs(bool(morsel["secure"]), seguro)
        self.assertEqual(str(morsel["max-age"]), "1800")
        return morsel.value

    def assertCookieBorrada(self, respuesta):
        morsel = self.cookie(respuesta)
        self.assertEqual(morsel.value, "")
        self.assertEqual(morsel["path"], "/api/v1/auth/session/")
        self.assertTrue(
            str(morsel["max-age"]) == "0" or "1970" in str(morsel["expires"]),
            morsel.OutputString(),
        )

    def assertRechazo(self, respuesta, estado):
        self.assertEqual(respuesta.status_code, estado, respuesta.content)
        cuerpo = respuesta.json()
        self.assertEqual(set(cuerpo), CLAVES_ENVELOPE)
        self.assertIs(cuerpo["success"], False)
        return cuerpo


class LoginDelNavegadorTests(SesionWebBase, TestCase):
    def test_responde_solo_el_access_sin_cache_y_con_cors_de_su_origen(self):
        respuesta = self.enviar(SESION, CREDENCIALES)

        self.assertAcceso(respuesta)
        self.assertEqual(respuesta.headers.get("Access-Control-Allow-Origin"), ORIGEN)
        self.assertEqual(
            respuesta.headers.get("Access-Control-Allow-Credentials"), "true"
        )

    def test_el_login_del_navegador_acepta_correo_y_solo_devuelve_el_access(self):
        respuesta = self.enviar(
            SESION, {"email": self.usuario.email, "password": CLAVE}
        )

        self.assertAcceso(respuesta)
        self.assertCookie(respuesta)
        self.assertNotIn("refresh", respuesta.content.decode())

    def test_el_login_del_navegador_rechaza_username_como_credencial(self):
        casos = {
            "solo-username": {"username": IDENTIFICADOR, "password": CLAVE},
            "mixto": {
                "email": CORREO,
                "username": IDENTIFICADOR,
                "password": CLAVE,
            },
        }
        for caso, datos in casos.items():
            with self.subTest(caso=caso):
                respuesta = self.enviar(SESION, datos)

                cuerpo = self.assertRechazo(respuesta, 400)
                self.assertIsNone(cuerpo["data"])
                self.assertNotIn(COOKIE, respuesta.cookies)
                self.assertNotIn("access", respuesta.content.decode())

    def test_la_cookie_es_httponly_lax_host_only_y_dura_30_minutos(self):
        # El navegador real de desarrollo llega por localhost:8000, no por el
        # `testserver` sintético del cliente de pruebas.
        with override_settings(DEBUG=True, ALLOWED_HOSTS=["localhost", "testserver"]):
            respuesta = self.enviar(
                SESION, CREDENCIALES, HTTP_HOST="localhost:8000"
            )

        self.assertAcceso(respuesta)
        self.assertCookie(respuesta, seguro=False)

    def test_la_cookie_es_secure_fuera_de_debug_local(self):
        with override_settings(DEBUG=False):
            respuesta = self.enviar(SESION, CREDENCIALES)

        self.assertAcceso(respuesta)
        self.assertCookie(respuesta, seguro=True)

    def test_la_cookie_es_secure_con_debug_fuera_de_loopback(self):
        # DEBUG solo relaja `Secure` por loopback HTTP; un host real sigue seguro.
        with override_settings(DEBUG=True):
            respuesta = self.enviar(SESION, CREDENCIALES)

        self.assertAcceso(respuesta)
        self.assertCookie(respuesta, seguro=True)

    def test_rechaza_sin_estado_de_sesion_sin_origen_exacto_o_cabecera(self):
        for caso, cambios in CONTEXTOS_RECHAZADOS.items():
            with self.subTest(caso=caso):
                respuesta = self.enviar(SESION, CREDENCIALES, **cambios)
                cuerpo = self.assertRechazo(respuesta, 403)
                self.assertIsNone(cuerpo["data"])
                self.assertNotIn(COOKIE, respuesta.cookies)
        # La caché solo guarda el tope de intentos: se limpia para que un 429 no
        # confunda la comprobación de que la sesión no cambió.
        cache.clear()
        self.assertAcceso(self.enviar(SESION, CREDENCIALES))


class TopeDeIntentosTests(SesionWebBase, TestCase):
    def test_el_login_del_navegador_comparte_el_tope_con_el_login_legacy(self):
        with self.subTest(direccion="navegador a legacy"):
            for _ in range(5):
                self.assertEqual(
                    self.enviar(
                        SESION,
                        {"email": CORREO, "password": "equivocada"},
                    ).status_code,
                    401,
                )
            heredado = self.cliente.post(
                TOKEN,
                {"email": CORREO, "password": CLAVE},
                format="json",
            )
            self.assertRechazo(heredado, 429)
            cache.clear()

        with self.subTest(direccion="legacy a navegador"):
            for _ in range(5):
                self.assertEqual(
                    self.cliente.post(
                        TOKEN,
                        {"email": CORREO, "password": "equivocada"},
                        format="json",
                    ).status_code,
                    401,
                )
            respuesta = self.enviar(SESION, CREDENCIALES)
            self.assertRechazo(respuesta, 429)


class RenovacionTests(SesionWebBase, TestCase):
    def test_renovar_rota_la_cookie_y_responde_solo_un_access_sin_cache(self):
        self.iniciar_sesion()
        anterior = self.cliente.cookies[COOKIE].value

        respuesta = self.enviar(RENOVACION, {})

        self.assertAcceso(respuesta)
        self.assertNotEqual(self.assertCookie(respuesta), anterior)

    def test_el_refresh_anterior_no_se_reutiliza_y_el_rechazo_no_borra_la_cookie(self):
        self.iniciar_sesion()
        anterior = self.cliente.cookies[COOKIE].value
        self.assertAcceso(self.enviar(RENOVACION, {}))
        vigente = self.cliente.cookies[COOKIE].value
        self.assertNotEqual(vigente, anterior)

        reuso = self.enviar(RENOVACION, {}, cliente=self.con_cookie(anterior))

        self.assertRechazo(reuso, 401)
        self.assertNotIn(COOKIE, reuso.cookies)
        self.assertEqual(self.cliente.cookies[COOKIE].value, vigente)
        self.assertAcceso(self.enviar(RENOVACION, {}))

    def test_sin_cookie_o_con_la_cookie_vencida_responde_401_sin_borrarla(self):
        vencida = RefreshToken.for_user(self.usuario)
        vencida.set_exp(lifetime=timedelta(seconds=-1))

        for caso, cliente in (
            ("sin-cookie", APIClient()),
            ("vencida", self.con_cookie(str(vencida))),
        ):
            with self.subTest(caso=caso):
                respuesta = self.enviar(RENOVACION, {}, cliente=cliente)

                self.assertRechazo(respuesta, 401)
                self.assertNotIn(COOKIE, respuesta.cookies)

    def test_la_renovacion_exige_origen_exacto_y_cabecera_sin_mover_la_sesion(self):
        self.iniciar_sesion()
        vigente = self.cliente.cookies[COOKIE].value

        for caso, cambios in CONTEXTOS_RECHAZADOS.items():
            with self.subTest(caso=caso):
                respuesta = self.enviar(RENOVACION, {}, **cambios)

                self.assertRechazo(respuesta, 403)
                self.assertNotIn(COOKIE, respuesta.cookies)
        self.assertEqual(self.cliente.cookies[COOKIE].value, vigente)
        self.assertAcceso(self.enviar(RENOVACION, {}))


class CierreDeSesionTests(SesionWebBase, TestCase):
    def test_el_logout_revoca_el_refresh_y_borra_la_cookie(self):
        self.iniciar_sesion()
        refresh = self.cliente.cookies[COOKIE].value

        respuesta = self.enviar(CIERRE, {})

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        cuerpo = respuesta.json()
        self.assertEqual(set(cuerpo), CLAVES_ENVELOPE)
        self.assertIs(cuerpo["success"], True)
        self.assertIsNone(cuerpo["data"])
        self.assertCookieBorrada(respuesta)
        self.assertRechazo(
            self.enviar(RENOVACION, {}, cliente=self.con_cookie(refresh)), 401
        )

    def test_el_logout_sin_cookie_es_idempotente_y_siempre_limpia(self):
        for intento in (1, 2):
            with self.subTest(intento=intento):
                respuesta = self.enviar(CIERRE, {}, cliente=APIClient())

                self.assertEqual(respuesta.status_code, 200, respuesta.content)
                cuerpo = respuesta.json()
                self.assertIs(cuerpo["success"], True)
                self.assertIsNone(cuerpo["data"])
                self.assertCookieBorrada(respuesta)

    def test_el_logout_exige_origen_exacto_y_cabecera_sin_mover_la_sesion(self):
        self.iniciar_sesion()
        vigente = self.cliente.cookies[COOKIE].value

        for caso, cambios in CONTEXTOS_RECHAZADOS.items():
            with self.subTest(caso=caso):
                respuesta = self.enviar(CIERRE, {}, **cambios)

                self.assertRechazo(respuesta, 403)
                self.assertNotIn(COOKIE, respuesta.cookies)
        self.assertEqual(self.cliente.cookies[COOKIE].value, vigente)
        self.assertAcceso(self.enviar(RENOVACION, {}))


class CorsDeLaSesionTests(SesionWebBase, TestCase):
    def test_el_preflight_del_navegador_habilita_cabecera_y_credenciales(self):
        respuesta = self.cliente.options(
            SESION,
            HTTP_ORIGIN=ORIGEN,
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="x-ppp-session",
        )

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(respuesta.headers.get("Access-Control-Allow-Origin"), ORIGEN)
        self.assertEqual(
            respuesta.headers.get("Access-Control-Allow-Credentials"), "true"
        )
        permitidas = {
            cabecera.strip().lower()
            for cabecera in respuesta.headers.get(
                "Access-Control-Allow-Headers", ""
            ).split(",")
        }
        self.assertIn("x-ppp-session", permitidas)

    def test_el_preflight_de_otro_origen_no_habilita_la_sesion(self):
        respuesta = self.cliente.options(
            SESION,
            HTTP_ORIGIN=ORIGEN_AJENO,
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="x-ppp-session",
        )

        self.assertNotIn("Access-Control-Allow-Origin", respuesta.headers)


class CompatibilidadLegacyTests(SesionWebBase, TestCase):
    def test_el_login_y_el_refresh_legacy_no_escriben_cookie(self):
        login = self.cliente.post(TOKEN, CREDENCIALES, format="json")

        self.assertEqual(login.status_code, 200, login.content)
        datos = login.json()["data"]
        self.assertEqual(set(datos), {"access", "refresh"})
        self.assertNotIn("Set-Cookie", login.headers)

        renovado = self.cliente.post(
            REFRESCO, {"refresh": datos["refresh"]}, format="json"
        )

        self.assertEqual(renovado.status_code, 200, renovado.content)
        self.assertEqual(set(renovado.json()["data"]), {"access", "refresh"})
        self.assertNotIn("Set-Cookie", renovado.headers)
