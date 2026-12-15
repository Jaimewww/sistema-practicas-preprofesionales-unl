"""S1/S4 «Inicio de sesión con correo y contraseña» sobre el ``URLConf`` real.

La ruta que se ejercita es la pública de ``config/urls.py``
(``api-v1-auth-token``), la misma que consume la SPA: no se monta la vista a
mano. S4 fija el contrato definitivo: el login público acepta **solo**
``{email, password}``. ``username`` deja de ser una credencial pública y
cualquier petición que lo envíe en el nivel superior —sola o junto al correo,
incluso vacío— es un error de la petición que no emite tokens. En la base de
datos ``username`` sigue siendo la identidad interna de Django.

Decisión de contrato que se fija aquí: el rechazo de credenciales es genérico y
**idéntico** para correo desconocido, correo ambiguo, cuenta inactiva y
contraseña incorrecta; ninguna de esas causas estrena texto, código ni estado
distintos (no hay oracle).

El tope de intentos (scope ``auth``, 5/min) no es el objeto de estas pruebas, así
que ``pedir`` limpia su contador de caché antes de cada intento; el tope se
prueba en ``test_auth_sesion.py``.
"""

from collections.abc import Callable

import yaml
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.contrato.exceptions import (
    CODIGO_AUTENTICACION,
    DETALLE_AUTENTICACION,
    MENSAJE_AUTENTICACION,
    MENSAJE_VALIDACION,
)
from apps.usuarios.models import Usuario

RUTA_TOKEN = "/api/v1/auth/token/"
CLAVE = "Clave-Segura-2026"
CORREO = "estudiante1@example.com"
CLAVES_ENVELOPE = {"success", "message", "data", "errors", "meta"}
REQUERIDO = "This field is required."
ESQUEMA_CREDENCIALES = "Credenciales"


class BaseDeAcceso:
    # Mixin: estas utilidades las aportan los ``TestCase`` que lo heredan.
    assertEqual: Callable[..., None]
    assertIn: Callable[..., None]
    assertIs: Callable[..., None]
    assertIsNone: Callable[..., None]
    assertNotIn: Callable[..., None]

    def setUp(self):
        self.cliente = APIClient()
        # La ruta sale del URLConf real: si desaparece o cambia de nombre, esto falla.
        self.url = reverse("api-v1-auth-token")
        self.assertEqual(self.url, RUTA_TOKEN)
        self.estudiante = self.crear("estudiante1", "Estudiante Uno", CORREO)

    def crear(self, username, nombre, email, activo=True):
        return Usuario.objects.create_user(
            username=username,
            nombre=nombre,
            email=email,
            rol=Usuario.Rol.ESTUDIANTE,
            password=CLAVE,
            is_active=activo,
        )

    def pedir(self, datos):
        """Un intento de login con el contador del tope de intentos en cero."""
        cache.clear()
        return self.cliente.post(self.url, datos, format="json")

    def assert_par_de_tokens(self, respuesta):
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        cuerpo = respuesta.json()
        self.assertEqual(set(cuerpo), CLAVES_ENVELOPE)
        self.assertIs(cuerpo["success"], True)
        self.assertIsNone(cuerpo["errors"])
        self.assertEqual(set(cuerpo["data"]), {"access", "refresh"})
        return cuerpo["data"]

    def assert_rechazo_generico(self, respuesta):
        """401 del contrato, sin texto propio de la causa y sin datos."""
        self.assertEqual(respuesta.status_code, 401, respuesta.content)
        cuerpo = respuesta.json()
        self.assertEqual(set(cuerpo), CLAVES_ENVELOPE)
        self.assertIs(cuerpo["success"], False)
        self.assertIsNone(cuerpo["data"])
        self.assertEqual(cuerpo["message"], MENSAJE_AUTENTICACION)
        self.assertEqual(
            cuerpo["errors"],
            {"detail": DETALLE_AUTENTICACION, "code": CODIGO_AUTENTICACION},
        )
        return cuerpo

    def assert_rechazo_de_validacion(self, respuesta):
        """400 del contrato, sin datos y sin tokens en ninguna clave."""
        self.assertEqual(respuesta.status_code, 400, respuesta.content)
        cuerpo = respuesta.json()
        self.assertEqual(set(cuerpo), CLAVES_ENVELOPE)
        self.assertIs(cuerpo["success"], False)
        self.assertIsNone(cuerpo["data"])
        self.assertEqual(cuerpo["message"], MENSAJE_VALIDACION)
        self.assertNotIn("access", cuerpo)
        self.assertNotIn("refresh", cuerpo)
        return cuerpo

    def assert_sesion_de(self, datos, usuario):
        """Los tokens del login abren ``/me/`` con la cuenta identificada."""
        cliente = APIClient()
        cliente.credentials(HTTP_AUTHORIZATION=f"Bearer {datos['access']}")

        perfil = cliente.get("/api/v1/me/")

        self.assertEqual(perfil.status_code, 200, perfil.content)
        self.assertEqual(perfil.json()["data"]["email"], usuario.email)


class AccesoConCorreoTests(BaseDeAcceso, TestCase):
    """S1/S4: el correo con su contraseña identifica la cuenta y emite los tokens."""

    def test_el_correo_con_su_contrasena_emite_el_par_y_abre_la_sesion(self):
        datos = self.assert_par_de_tokens(
            self.pedir({"email": CORREO, "password": CLAVE})
        )

        self.assert_sesion_de(datos, self.estudiante)

    def test_el_correo_se_resuelve_sin_distinguir_mayusculas(self):
        datos = self.assert_par_de_tokens(
            self.pedir({"email": "ESTUDIANTE1@Example.COM", "password": CLAVE})
        )

        self.assert_sesion_de(datos, self.estudiante)


class RechazoGenericoTests(BaseDeAcceso, TestCase):
    """El 401 no distingue la causa: mismo cuerpo para todas."""

    def referencia(self):
        """Cuerpo del rechazo por contraseña incorrecta: la referencia de igualdad."""
        return self.assert_rechazo_generico(
            self.pedir({"email": CORREO, "password": "equivocada"})
        )

    def test_credenciales_invalidas_reciben_el_mismo_rechazo(self):
        referencia = self.referencia()

        for datos in (
            {"email": CORREO, "password": "equivocada"},
            {"email": "no-existe@example.com", "password": CLAVE},
        ):
            with self.subTest(email=datos["email"]):
                respuesta = self.pedir(datos)

                self.assertEqual(self.assert_rechazo_generico(respuesta), referencia)
                texto = respuesta.content.decode()
                self.assertNotIn(CLAVE, texto)
                self.assertNotIn("equivocada", texto)

    def test_la_cuenta_inactiva_recibe_el_mismo_rechazo(self):
        referencia = self.referencia()
        self.crear("inactivo1", "Inactiva", "inactivo1@example.com", activo=False)

        respuesta = self.pedir({"email": "inactivo1@example.com", "password": CLAVE})

        self.assertEqual(self.assert_rechazo_generico(respuesta), referencia)

    def test_un_correo_ambiguo_recibe_el_mismo_rechazo(self):
        """Dos filas que solo difieren en mayúsculas: no se elige ninguna."""
        self.crear("ana.par", "Ana Par", "ana.par@example.com")
        self.crear("ana.par.2", "Ana Par Dos", "Ana.Par@example.com")
        referencia = self.referencia()

        ambiguos = (
            "ana.par@example.com",
            "ANA.PAR@EXAMPLE.COM",
            "ana.par.2@example.com",
        )
        for correo in ambiguos:
            with self.subTest(email=correo):
                respuesta = self.pedir({"email": correo, "password": CLAVE})

                self.assertEqual(self.assert_rechazo_generico(respuesta), referencia)


class SoloCorreoTests(BaseDeAcceso, TestCase):
    """S4: ``username`` no es una credencial pública, ni sola ni junto al correo."""

    def test_un_username_valido_por_si_solo_se_rechaza_sin_tokens(self):
        cuerpo = self.assert_rechazo_de_validacion(
            self.pedir({"username": self.estudiante.username, "password": CLAVE})
        )

        self.assertEqual(cuerpo["errors"], {"email": [REQUERIDO]})

    def test_enviar_correo_y_usuario_juntos_se_rechaza_sin_emitir_tokens(self):
        self.assert_rechazo_de_validacion(
            self.pedir(
                {
                    "email": CORREO,
                    "username": self.estudiante.username,
                    "password": CLAVE,
                }
            )
        )

    def test_un_username_vacio_junto_al_correo_tambien_se_rechaza(self):
        self.assert_rechazo_de_validacion(
            self.pedir({"email": CORREO, "username": "", "password": CLAVE})
        )


class CamposRequeridosTests(BaseDeAcceso, TestCase):
    """S4: el contrato público exige ``email`` y ``password``."""

    def test_una_peticion_sin_email_es_400_con_el_campo_requerido(self):
        cuerpo = self.assert_rechazo_de_validacion(self.pedir({"password": CLAVE}))

        self.assertEqual(cuerpo["errors"], {"email": [REQUERIDO]})

    def test_una_peticion_vacia_exige_los_dos_campos(self):
        cuerpo = self.assert_rechazo_de_validacion(self.pedir({}))

        self.assertEqual(
            cuerpo["errors"], {"email": [REQUERIDO], "password": [REQUERIDO]}
        )


class DocumentoSoloCorreoTests(BaseDeAcceso, TestCase):
    """S4: el OpenAPI real publica solo ``email`` y ``password`` como requeridos."""

    @override_settings(DEBUG=True)
    def test_el_esquema_del_login_no_publica_username(self):
        documento = yaml.safe_load(self.client.get("/api/v1/schema/").content)

        operacion = documento["paths"][RUTA_TOKEN]["post"]
        referencia = operacion["requestBody"]["content"]["application/json"]["schema"]
        self.assertEqual(
            referencia["$ref"], f"#/components/schemas/{ESQUEMA_CREDENCIALES}"
        )

        esquema = documento["components"]["schemas"][ESQUEMA_CREDENCIALES]
        self.assertEqual(set(esquema["properties"]), {"email", "password"})
        self.assertEqual(set(esquema["required"]), {"email", "password"})
        self.assertNotIn("username", esquema["properties"])
