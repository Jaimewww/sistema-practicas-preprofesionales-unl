"""``GET /api/v1/carreras/{codigo}/configuracion/`` (RF-12, S4-S6, L5).

Adaptador HTTP de lectura de la configuración persistida por modalidad: el mismo
rol —``coordinador``, comprobado en ``initial()`` antes de la carrera— y el mismo
alcance por carrera que el ``PUT`` (otro coordinador recibe 403) y el mismo 404
para un código inexistente. Leer **no** crea ni modifica nada: no hay respaldo a
otra modalidad ni horas por defecto.

L5: el ``data`` del envelope es una lista con **dos** entradas, en el orden de
``ConfiguracionCarrera.Modalidad`` (``laboral``, ``comunitaria``); cada entrada
lleva ``modalidad`` y ``configuracion``, que es el mismo DTO del ``PUT`` o
``null`` cuando esa modalidad aún no tiene fila vigente. La fila vigente es la de
mayor ``vigente_desde`` no posterior a la fecha local; el mayor ``pk`` desempata.

El ``PUT`` conserva su contrato y sus rechazos: la regresión de S5 la cubre
``test_configuracion_carrera_api.py``, que estas pruebas no reescriben; acá solo se
comprueba que la lectura no le deja al ``PUT`` ninguna fila creada.
"""

from collections.abc import Callable
from typing import Any, Protocol, cast

from django.test import TestCase

from apps.carreras.models import Carrera, ConfiguracionCarrera
from apps.carreras.services import MENSAJE_COORDINADOR_CONFIGURACION
from apps.usuarios.models import Usuario
from tests.integration.test_configuracion_carrera_api import (
    CAMPOS_RESPUESTA,
    ConfiguracionFixturesMixin,
    cuerpo_configuracion,
    hoy,
)
from tests.integration.test_reportes_flujo import crear_usuario

CONFIGURACION = "/api/v1/carreras/{}/configuracion/"
MODALIDADES = ("laboral", "comunitaria")
CAMPOS_ENTRADA = {"modalidad", "configuracion"}


class RespuestaAPI(Protocol):
    """Lo que estas pruebas leen de la respuesta HTTP de la API.

    El cliente de pruebas de DRF devuelve un ``HttpResponse`` al que Django le
    agrega ``.json()`` en tiempo de ejecución; ni Django ni DRF declaran ese
    método, así que el contrato que usa la prueba se declara acá.
    """

    status_code: int
    content: bytes

    def json(self) -> Any: ...


class LecturaConfiguracionMixin(ConfiguracionFixturesMixin):
    """Suma la carrera sin configuración y los helpers de la lectura."""

    sin_configuracion: Carrera
    coordinador_sin_configuracion: Usuario

    assertEqual: Callable[..., None]
    assertFalse: Callable[..., None]
    assertIsNone: Callable[..., None]
    assertLessEqual: Callable[..., None]
    assertNotEqual: Callable[..., None]
    assertTrue: Callable[..., None]

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # Tercera carrera sin ninguna fila: el caso «aún sin configuración» (L5).
        cls.sin_configuracion = Carrera.objects.create(
            codigo="ART-001", nombre="Artes Escénicas"
        )
        cls.coordinador_sin_configuracion = crear_usuario(
            "coordinador_sin_cfg",
            Usuario.Rol.COORDINADOR,
            cls.sin_configuracion,
        )

    def leer(self, usuario=None, codigo=None) -> RespuestaAPI:
        """``GET`` de la ruta real con el actor pedido (por defecto, la carrera base)."""
        destino = self.carrera.codigo if codigo is None else codigo
        respuesta = self.cliente(usuario).get(CONFIGURACION.format(destino))
        # El cliente de pruebas de DRF no declara el tipo de su respuesta.
        return cast(RespuestaAPI, respuesta)

    def configuracion_de(self, data, modalidad):
        """La entrada de esa modalidad en la lista de L5 (falla si no aparece)."""
        for entrada in data:
            if entrada["modalidad"] == modalidad:
                return entrada["configuracion"]
        raise AssertionError(f"La lectura no incluyó la modalidad {modalidad}.")

    def fotografia_configuracion(self):
        """Todas las columnas de todas las filas: leer no puede cambiarlas (S4)."""
        return tuple(
            ConfiguracionCarrera.objects.order_by("pk").values_list(
                "pk",
                "carrera_id",
                "modalidad",
                "horas_requeridas",
                "plazo_reporte_dias",
                "plazo_revision_dias",
                "umbral_rezago",
                "vigente_desde",
            )
        )

    def fotografia_completa(self):
        """Filas de configuración con sus valores y el conteo de todos los modelos."""
        return (self.fotografia_configuracion(), self.fotografia())

    def assertSinEscrituras(self, antes):
        self.assertEqual(self.fotografia_completa(), antes)


class LecturaConfiguracionTests(LecturaConfiguracionMixin, TestCase):
    """S4/S6: el coordinador de la carrera lee la configuración persistida."""

    def test_el_coordinador_lee_una_entrada_por_modalidad_en_orden_del_modelo(self):
        data = self.assertExito(self.leer(self.coordinador))

        self.assertEqual(
            [entrada["modalidad"] for entrada in data], list(MODALIDADES)
        )
        for entrada, modalidad in zip(data, MODALIDADES):
            with self.subTest(modalidad=modalidad):
                self.assertEqual(set(entrada), CAMPOS_ENTRADA)
                configuracion = entrada["configuracion"]
                self.assertEqual(set(configuracion), CAMPOS_RESPUESTA)
                self.assertEqual(configuracion["carrera"], self.carrera.codigo)
                self.assertEqual(configuracion["modalidad"], modalidad)
                self.assertEqual(configuracion["horas_requeridas"], 240)
                self.assertEqual(configuracion["vigente_desde"], "2020-01-01")
                guardada = ConfiguracionCarrera.objects.get(pk=configuracion["id"])
                self.assertEqual(
                    (guardada.carrera_id, guardada.modalidad),
                    (self.carrera.pk, modalidad),
                )
                self.assertEqual(guardada.horas_requeridas, 240)

    def test_una_carrera_sin_configuracion_devuelve_sus_modalidades_en_null(self):
        """L5: la modalidad sin fila se documenta como ``null``, no se inventa."""
        data = self.assertExito(
            self.leer(
                self.coordinador_sin_configuracion, self.sin_configuracion.codigo
            )
        )

        self.assertEqual(
            data,
            [
                {"modalidad": "laboral", "configuracion": None},
                {"modalidad": "comunitaria", "configuracion": None},
            ],
        )
        self.assertFalse(
            ConfiguracionCarrera.objects.filter(
                carrera=self.sin_configuracion
            ).exists()
        )

    def test_la_modalidad_sin_fila_se_lee_en_null_junto_a_la_configurada(self):
        laboral = ConfiguracionCarrera.objects.create(
            carrera=self.sin_configuracion,
            modalidad="laboral",
            horas_requeridas=480,
            vigente_desde=hoy(),
        )

        data = self.assertExito(
            self.leer(
                self.coordinador_sin_configuracion, self.sin_configuracion.codigo
            )
        )

        leida = self.configuracion_de(data, "laboral")
        self.assertEqual((leida["id"], leida["horas_requeridas"]), (laboral.pk, 480))
        self.assertIsNone(self.configuracion_de(data, "comunitaria"))

    def test_cada_coordinador_lee_la_configuracion_de_su_propia_carrera(self):
        data = self.assertExito(
            self.leer(self.coordinador_par, self.otra_carrera.codigo)
        )

        for entrada, modalidad in zip(data, MODALIDADES):
            with self.subTest(modalidad=modalidad):
                configuracion = entrada["configuracion"]
                self.assertEqual(configuracion["carrera"], self.otra_carrera.codigo)
                self.assertEqual(configuracion["modalidad"], modalidad)


class LecturaConfiguracionAlcanceTests(LecturaConfiguracionMixin, TestCase):
    """S4/S6: mismo alcance por rol y por carrera que el ``PUT``, sin escrituras."""

    def test_sin_token_responde_401_con_el_envelope(self):
        antes = self.fotografia_completa()

        self.assertRechazo(
            self.leer(None),
            401,
            "Autenticación requerida.",
            {"detail": "Se requiere autenticación.", "code": "no_autenticado"},
        )
        self.assertSinEscrituras(antes)

    def test_una_cuenta_inactiva_responde_401_sin_escribir(self):
        inactivo = crear_usuario(
            "coordinador_inactivo", Usuario.Rol.COORDINADOR, self.carrera
        )
        Usuario.objects.filter(pk=inactivo.pk).update(is_active=False)
        antes = self.fotografia_completa()

        self.assertRechazo(
            self.leer(inactivo),
            401,
            "Autenticación requerida.",
            {"detail": "Se requiere autenticación.", "code": "no_autenticado"},
        )
        self.assertSinEscrituras(antes)

    def test_los_demas_roles_reciben_403_sin_escribir(self):
        antes = self.fotografia_completa()
        actores = {
            "estudiante": self.estudiante,
            "tutor_academico": self.tutor,
            "tutor_entidad": self.externo,
            "director": self.director,
            "secretaria": self.secretaria,
        }
        for rol, actor in actores.items():
            with self.subTest(rol=rol):
                self.assertRechazo(
                    self.leer(actor),
                    403,
                    "Permiso denegado.",
                    {
                        "detail": MENSAJE_COORDINADOR_CONFIGURACION,
                        "code": "permiso_denegado",
                    },
                )
        self.assertSinEscrituras(antes)

    def test_el_coordinador_de_otra_carrera_recibe_403_sin_escribir(self):
        antes = self.fotografia_completa()

        self.assertRechazo(
            self.leer(self.coordinador_par),
            403,
            "Permiso denegado.",
            {
                "detail": MENSAJE_COORDINADOR_CONFIGURACION,
                "code": "permiso_denegado",
            },
        )
        self.assertSinEscrituras(antes)

    def test_el_rol_se_comprueba_antes_que_la_carrera(self):
        """Un rol ajeno recibe 403 aunque el código no exista, igual que el ``PUT``."""
        respuesta = self.leer(self.estudiante, "NO-EXISTE")

        self.assertEqual(respuesta.status_code, 403)
        self.assertEqual(respuesta.json()["errors"]["code"], "permiso_denegado")

    def test_un_codigo_de_carrera_inexistente_responde_404_sin_escribir(self):
        antes = self.fotografia_completa()

        self.assertRechazo(
            self.leer(self.coordinador, "NO-EXISTE"),
            404,
            "Recurso no encontrado.",
            {"detail": "No encontrado.", "code": "no_encontrado"},
        )
        self.assertSinEscrituras(antes)


class LecturaConfiguracionSinEscriturasTests(LecturaConfiguracionMixin, TestCase):
    """S4: leer no crea ni modifica datos — ni filas de configuración ni prácticas."""

    def test_leer_la_configuracion_presente_y_la_faltante_no_escribe_nada(self):
        antes = self.fotografia_completa()
        practicas_antes = self.fotografia_practicas()

        self.assertExito(self.leer(self.coordinador))
        self.assertExito(
            self.leer(
                self.coordinador_sin_configuracion, self.sin_configuracion.codigo
            )
        )

        self.assertSinEscrituras(antes)
        self.assertEqual(self.fotografia_practicas(), practicas_antes)
        self.assertFalse(
            ConfiguracionCarrera.objects.filter(
                carrera=self.sin_configuracion
            ).exists()
        )

    def test_leer_repetidamente_no_agrega_filas_ni_adelanta_la_vigencia(self):
        antes = self.fotografia_configuracion()

        for intento in range(3):
            with self.subTest(intento=intento):
                self.assertExito(self.leer(self.coordinador))

        self.assertEqual(self.fotografia_configuracion(), antes)
        self.assertFalse(
            ConfiguracionCarrera.objects.filter(
                carrera=self.carrera, vigente_desde__gt=hoy()
            ).exists()
        )


class LecturaYGuardadoTests(LecturaConfiguracionMixin, TestCase):
    """S5/S6: el ``PUT`` conserva su contrato y la lectura no le deja filas creadas."""

    def test_el_get_no_crea_la_fila_que_el_put_si_escribe(self):
        codigo = self.sin_configuracion.codigo
        self.assertExito(self.leer(self.coordinador_sin_configuracion, codigo))
        self.assertFalse(
            ConfiguracionCarrera.objects.filter(
                carrera=self.sin_configuracion
            ).exists()
        )

        guardada = self.assertExito(
            self.configurar(
                self.coordinador_sin_configuracion, cuerpo_configuracion(), codigo
            )
        )
        data = self.assertExito(self.leer(self.coordinador_sin_configuracion, codigo))

        self.assertEqual(self.configuracion_de(data, "laboral"), guardada)
        self.assertIsNone(self.configuracion_de(data, "comunitaria"))

