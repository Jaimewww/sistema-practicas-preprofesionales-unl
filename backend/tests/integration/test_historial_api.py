# pyright: reportMissingImports=false, reportAttributeAccessIssue=false
"""API real del historial de una práctica (#156, RF-10).

La ruta vive temporalmente en este módulo para probar el contrato HTTP sin tocar
``config/urls.py``: Jaime hará el registro global al entregar la implementación.
"""

import yaml
from django.test import TestCase, override_settings
from django.urls import path
from django.utils.dateparse import parse_datetime
from drf_spectacular.views import SpectacularAPIView

from apps.auditoria.api import HistorialPracticaView
from apps.auditoria.models import HistorialEstado
from apps.practicas.models import Practica
from apps.usuarios.models import Usuario
from tests.integration.test_horas_acumuladas import HorasAcumuladasFixturesMixin

RUTA = "/api/v1/practicas/{}/historial/"
RUTA_SCHEMA = RUTA.format("{practica_id}")
CAMPOS = {
    "estado_anterior",
    "estado_anterior_display",
    "estado_nuevo",
    "estado_nuevo_display",
    "autor",
    "fecha",
    "motivo",
}

urlpatterns = [
    path(
        "api/v1/practicas/<int:practica_id>/historial/",
        HistorialPracticaView.as_view(),
        name="historial-practica",
    ),
    path("api/v1/schema/", SpectacularAPIView.as_view(), name="api-v1-spectacular"),
]


@override_settings(ROOT_URLCONF=__name__)
class HistorialPracticaApiTests(HorasAcumuladasFixturesMixin, TestCase):
    """El historial real es visible, ordenado y estrictamente de solo lectura."""

    def registrar(self, practica, anterior, nuevo, motivo=""):
        registro = HistorialEstado(
            practica=practica,
            estado_anterior=anterior,
            estado_nuevo=nuevo,
            autor=self.coordinador,
            motivo=motivo,
        )
        registro.full_clean()
        registro.save()
        return registro

    def historial(self, usuario, practica=None):
        objetivo = self.practica if practica is None else practica
        pk = objetivo.pk if isinstance(objetivo, Practica) else objetivo
        return self.cliente(usuario).get(RUTA.format(pk))

    def fotografia_historial(self):
        return tuple(
            HistorialEstado.objects.order_by("pk").values_list(
                "pk",
                "practica_id",
                "estado_anterior",
                "estado_nuevo",
                "autor_id",
                "fecha",
                "motivo",
            )
        )

    def test_devuelve_los_eventos_persistidos_en_orden_y_sin_escribir(self):
        inicial = self.registrar(self.practica, None, Practica.Estado.ASIGNADA)
        inicio = self.registrar(
            self.practica,
            Practica.Estado.ASIGNADA,
            Practica.Estado.EN_CURSO,
        )
        antes = self.fotografia_historial()

        eventos = self.assertExito(self.historial(self.director))

        self.assertEqual(len(eventos), 2)
        self.assertEqual(
            [evento["estado_nuevo"] for evento in eventos],
            [Practica.Estado.ASIGNADA, Practica.Estado.EN_CURSO],
        )
        for evento in eventos:
            self.assertEqual(set(evento), CAMPOS)
        self.assertIsNone(eventos[0]["estado_anterior"])
        self.assertEqual(eventos[0]["estado_anterior_display"], "")
        self.assertEqual(eventos[1]["estado_anterior"], Practica.Estado.ASIGNADA)
        self.assertEqual(
            eventos[1]["estado_nuevo_display"],
            Practica.Estado.EN_CURSO.label,
        )
        self.assertEqual(eventos[0]["autor"], self.coordinador.nombre)
        self.assertEqual(eventos[0]["motivo"], "")
        self.assertEqual(parse_datetime(eventos[0]["fecha"]), inicial.fecha)
        self.assertEqual(parse_datetime(eventos[1]["fecha"]), inicio.fecha)
        self.assertEqual(self.fotografia_historial(), antes)

    def test_una_practica_visible_sin_historial_devuelve_lista_vacia(self):
        self.assertEqual(
            self.assertExito(self.historial(self.director, self.practica_par)),
            [],
        )

    def test_respeta_el_rol_y_el_alcance_de_la_practica(self):
        for actor in (self.coordinador, self.director):
            with self.subTest(visible=actor.username):
                self.assertExito(self.historial(actor))

        for actor in (
            self.estudiante,
            self.secretaria,
            self.tutor,
            self.externo,
            self.par,
            self.otro_tutor,
        ):
            with self.subTest(rol_rechazado=actor.username):
                respuesta = self.historial(actor)
                self.assertEqual(respuesta.status_code, 403)
                self.assertEqual(respuesta.json()["errors"]["code"], "permiso_denegado")

        self.assertExito(self.historial(self.coordinador_par, self.ajena))
        self.assertEqual(
            self.historial(self.coordinador_par, self.practica).status_code,
            404,
        )

    def test_practica_ajena_e_inexistente_tienen_exactamente_el_mismo_404(self):
        ajena = self.historial(self.director, self.ajena)
        inexistente = self.historial(self.director, 999_999)

        self.assertEqual(ajena.status_code, 404)
        self.assertEqual(inexistente.status_code, 404)
        self.assertEqual(ajena.json(), inexistente.json())
        self.assertRechazo(
            inexistente,
            404,
            "Recurso no encontrado.",
            {"detail": "No encontrado.", "code": "no_encontrado"},
        )

    def test_anonimo_e_inactivo_reciben_401_sin_escribir(self):
        self.registrar(self.practica, None, Practica.Estado.ASIGNADA)
        inactivo = Usuario.objects.create_user(
            username="inactivo-historial",
            nombre="Inactivo Historial",
            email="inactivo-historial@example.com",
            rol=Usuario.Rol.ESTUDIANTE,
            password=None,
        )
        Usuario.objects.filter(pk=inactivo.pk).update(is_active=False)
        antes = self.fotografia_historial()

        for actor in (None, inactivo, Usuario(username="fantasma-historial")):
            with self.subTest(actor=getattr(actor, "username", "anonimo")):
                self.assertRechazo(
                    self.historial(actor),
                    401,
                    "Autenticación requerida.",
                    {"detail": "Se requiere autenticación.", "code": "no_autenticado"},
                )

        self.assertEqual(self.fotografia_historial(), antes)

    def test_solo_get_esta_permitido_y_no_cambia_el_historial(self):
        self.registrar(self.practica, None, Practica.Estado.ASIGNADA)
        antes = self.fotografia_historial()
        ruta = RUTA.format(self.practica.pk)

        for metodo in ("post", "put", "patch", "delete"):
            with self.subTest(metodo=metodo):
                respuesta = getattr(self.cliente(self.director), metodo)(ruta)
                self.assertEqual(respuesta.status_code, 405)

        self.assertEqual(self.fotografia_historial(), antes)

    @override_settings(DEBUG=True)
    def test_openapi_documenta_el_dto_y_los_errores(self):
        documento = yaml.safe_load(self.client.get("/api/v1/schema/").content)
        ruta = documento["paths"][RUTA_SCHEMA]

        self.assertEqual(set(ruta), {"get"})
        operacion = ruta["get"]
        self.assertLessEqual({"200", "401", "403", "404"}, set(operacion["responses"]))
        self.assertEqual(operacion["security"], [{"jwtAuth": []}])

        componentes = documento["components"]["schemas"]
        self.assertEqual(
            operacion["responses"]["200"]["content"]["application/json"]["schema"],
            {"$ref": "#/components/schemas/HistorialPracticaEnvelope"},
        )
        envelope = componentes["HistorialPracticaEnvelope"]["properties"]
        self.assertEqual(set(envelope), {"success", "message", "data", "errors", "meta"})
        self.assertEqual(envelope["data"]["type"], "array")
        self.assertEqual(
            envelope["data"]["items"],
            {"$ref": "#/components/schemas/HistorialEstado"},
        )
        self.assertEqual(set(componentes["HistorialEstado"]["properties"]), CAMPOS)
