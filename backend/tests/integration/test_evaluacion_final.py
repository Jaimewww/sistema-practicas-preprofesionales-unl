"""Pruebas de integración HTTP y OpenAPI para C-11 (POST /api/v1/practicas/{id}/evaluacion/).

Ejecuta las peticiones contra el ``URLConf`` real (``config.urls``) y verifica el
flujo completo con JWT, el envelope universal de #77, la frontera 69,99 % vs 70 %,
los rechazos de rango y campos no autorizados, la falta de informe externo o
comunitario y del informe del estudiante validado, el aislamiento de roles/tutores
(404 indistinguible entre inexistente y ajena) y el esquema OpenAPI publicado.
"""

import shutil
import tempfile
from datetime import date
from decimal import Decimal
from typing import cast

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils.dateparse import parse_datetime
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.actividades.models import EvaluacionFinal, InformeEstudiante, InformeFinal
from apps.auditoria.models import HistorialEstado
from apps.carreras.models import Carrera
from apps.entidades.models import EntidadReceptora
from apps.practicas.models import AsignacionTutor, Periodo, Practica
from apps.usuarios.models import Usuario
from tests.integration.test_inicio_practica import RespuestaAPI

EVALUACION_URL = "/api/v1/practicas/{}/evaluacion/"
CAMPOS_EVALUACION = {"id", "practica_id", "porcentaje", "resultado", "autor_id", "fecha"}
PDF = b"%PDF-1.4\n% informe final del estudiante\n"


def _pdf(nombre="informe-estudiante.pdf"):
    return SimpleUploadedFile(nombre, PDF, content_type="application/pdf")


def _usuario(username, rol, carrera=None, **extra):
    return Usuario.objects.create_user(
        username=username,
        nombre=username.title(),
        email=f"{username}@example.com",
        rol=rol,
        carrera=carrera,
        password=None,
        **extra,
    )


def _cliente_con_token(usuario: Usuario) -> APIClient:
    client = APIClient()
    token = str(RefreshToken.for_user(usuario).access_token)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


class EvaluacionFinalApiTests(TestCase):
    carrera: Carrera
    entidad: EntidadReceptora
    periodo: Periodo
    estudiante: Usuario
    tutor: Usuario
    otro_tutor: Usuario
    tutor_entidad: Usuario
    coordinador: Usuario
    director: Usuario
    secretaria: Usuario

    @classmethod
    def setUpClass(cls):
        cls._media = tempfile.mkdtemp(prefix="rf17-api-")
        cls._media_override = override_settings(MEDIA_ROOT=cls._media)
        cls._media_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        try:
            super().tearDownClass()
        finally:
            cls._media_override.disable()
            shutil.rmtree(cls._media, ignore_errors=True)

    @classmethod
    def setUpTestData(cls):
        cls.carrera = Carrera.objects.create(
            codigo="ING-SIS", nombre="Ingeniería de Sistemas"
        )
        cls.entidad = EntidadReceptora.objects.create(nombre="GAD Loja")
        cls.periodo = Periodo.objects.create(
            nombre="2026-1",
            fecha_inicio=date(2026, 4, 1),
            fecha_fin=date(2026, 8, 31),
        )
        cls.estudiante = _usuario("est_c11", Usuario.Rol.ESTUDIANTE, cls.carrera)
        cls.tutor = _usuario("tut_c11", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera)
        cls.otro_tutor = _usuario(
            "otro_tut_c11", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera
        )
        cls.tutor_entidad = _usuario("ent_c11", Usuario.Rol.TUTOR_ENTIDAD)
        cls.coordinador = _usuario("coord_c11", Usuario.Rol.COORDINADOR, cls.carrera)
        cls.director = _usuario("dir_c11", Usuario.Rol.DIRECTOR, cls.carrera)
        cls.secretaria = _usuario("sec_c11", Usuario.Rol.SECRETARIA, cls.carrera)

    def _crear_practica(
        self,
        *,
        tipo=Practica.Tipo.LABORAL,
        estado=Practica.Estado.EN_REVISION_FINAL,
        con_informe_externo=True,
        estado_informe_estudiante=InformeEstudiante.Estado.VALIDADO,
    ):
        es_laboral = tipo == Practica.Tipo.LABORAL
        practica = Practica.objects.create(
            estudiante=self.estudiante,
            carrera=self.carrera,
            entidad=self.entidad if es_laboral else None,
            periodo=self.periodo,
            tipo=tipo,
            subtipo=Practica.Subtipo.PRACTICA if es_laboral else "",
            proyecto_vinculacion="" if es_laboral else "Vinculación Digital",
            horas_requeridas=160 if es_laboral else 96,
            tutor_entidad=self.tutor_entidad if es_laboral else None,
            estado=estado,
        )
        AsignacionTutor.objects.create(
            practica=practica,
            tutor_academico=self.tutor,
            desde=date(2026, 4, 1),
        )
        if es_laboral and con_informe_externo:
            InformeFinal.objects.create(
                practica=practica,
                tutor_entidad=self.tutor_entidad,
                contenido="Informe externo satisfactorio.",
            )
        if estado_informe_estudiante is not None:
            InformeEstudiante.objects.create(
                practica=practica,
                estudiante=self.estudiante,
                version=1,
                estado=estado_informe_estudiante,
                archivo=_pdf(),
            )
        return practica

    def _post(self, client: APIClient, practica_id: int, data) -> RespuestaAPI:
        return cast(
            RespuestaAPI,
            client.post(
                EVALUACION_URL.format(practica_id), data=data, format="json"
            ),
        )

    def test_70_por_ciento_persiste_aprobada_sin_cerrar_practica(self):
        practica = self._crear_practica()
        client = _cliente_con_token(self.tutor)

        resp = self._post(client, practica.pk, {"porcentaje": "70"})
        body = resp.json()

        self.assertEqual(resp.status_code, 201)
        self.assertTrue(body["success"])
        self.assertEqual(set(body["data"]), CAMPOS_EVALUACION)
        self.assertEqual(body["data"]["practica_id"], practica.pk)
        self.assertEqual(body["data"]["porcentaje"], "70.00")
        self.assertEqual(body["data"]["resultado"], "aprobada")
        self.assertEqual(body["data"]["autor_id"], self.tutor.pk)
        self.assertIsNotNone(parse_datetime(body["data"]["fecha"]))

        guardada = EvaluacionFinal.objects.get(practica=practica)
        self.assertEqual(guardada.porcentaje, Decimal("70.00"))
        self.assertEqual(guardada.resultado, EvaluacionFinal.Resultado.APROBADA)
        self.assertEqual(guardada.autor_id, self.tutor.pk)
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)
        self.assertEqual(HistorialEstado.objects.filter(practica=practica).count(), 0)

    def test_69_99_por_ciento_persiste_no_aprobada(self):
        practica = self._crear_practica()
        client = _cliente_con_token(self.tutor)

        resp = self._post(client, practica.pk, {"porcentaje": "69.99"})
        body = resp.json()

        self.assertEqual(resp.status_code, 201)
        self.assertTrue(body["success"])
        self.assertEqual(body["data"]["porcentaje"], "69.99")
        self.assertEqual(body["data"]["resultado"], "no_aprobada")
        self.assertEqual(body["data"]["autor_id"], self.tutor.pk)

    def test_comunitaria_sin_informe_vinculacion_responde_409_sin_crear_evaluacion(self):
        practica = self._crear_practica(
            tipo=Practica.Tipo.COMUNITARIA, con_informe_externo=False
        )
        client = _cliente_con_token(self.tutor)

        resp = self._post(client, practica.pk, {"porcentaje": 92.5})
        body = resp.json()

        self.assertEqual(resp.status_code, 409)
        self.assertFalse(body["success"])
        self.assertEqual(body["errors"]["code"], "falta_informe_externo")
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_laboral_sin_informe_externo_responde_409(self):
        practica = self._crear_practica(con_informe_externo=False)
        client = _cliente_con_token(self.tutor)

        resp = self._post(client, practica.pk, {"porcentaje": 85})
        body = resp.json()

        self.assertEqual(resp.status_code, 409)
        self.assertFalse(body["success"])
        self.assertEqual(body["errors"]["code"], "falta_informe_externo")
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_sin_informe_estudiante_validado_responde_409(self):
        for estado_inf in (
            None,
            InformeEstudiante.Estado.EN_REVISION,
            InformeEstudiante.Estado.DEVUELTO,
        ):
            practica = self._crear_practica(estado_informe_estudiante=estado_inf)
            client = _cliente_con_token(self.tutor)

            resp = self._post(client, practica.pk, {"porcentaje": 85})
            body = resp.json()

            self.assertEqual(resp.status_code, 409)
            self.assertEqual(body["errors"]["code"], "falta_informe_estudiante")
            self.assertEqual(
                EvaluacionFinal.objects.filter(practica=practica).count(), 0
            )

    def test_practica_fuera_de_revision_final_responde_409(self):
        practica = self._crear_practica(estado=Practica.Estado.EN_CURSO)
        client = _cliente_con_token(self.tutor)

        resp = self._post(client, practica.pk, {"porcentaje": 85})
        body = resp.json()

        self.assertEqual(resp.status_code, 409)
        self.assertEqual(body["errors"]["code"], "practica_no_en_revision_final")

    def test_evaluacion_duplicada_responde_409(self):
        practica = self._crear_practica()
        client = _cliente_con_token(self.tutor)

        primera = self._post(client, practica.pk, {"porcentaje": 70})
        self.assertEqual(primera.status_code, 201)

        segunda = self._post(client, practica.pk, {"porcentaje": 95})
        body = segunda.json()
        self.assertEqual(segunda.status_code, 409)
        self.assertEqual(body["errors"]["code"], "evaluacion_ya_registrada")
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 1)

    def test_porcentajes_fuera_de_rango_e_invalidos_responden_400(self):
        practica = self._crear_practica()
        client = _cliente_con_token(self.tutor)

        cuerpos = (
            {"porcentaje": "-0.01"},
            {"porcentaje": "100.01"},
            {"porcentaje": 150},
            {"porcentaje": "70.123"},
            {"porcentaje": True},
            {"porcentaje": "setenta"},
            {"porcentaje": None},
            {},
        )
        for payload in cuerpos:
            resp = self._post(client, practica.pk, payload)
            self.assertEqual(resp.status_code, 400, f"Falló con payload={payload!r}")
            body = resp.json()
            self.assertFalse(body["success"])
            self.assertIn("porcentaje", body["errors"])

        resp_lista = self._post(client, practica.pk, [70])
        self.assertEqual(resp_lista.status_code, 400)
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_campos_no_autorizados_responden_400(self):
        practica = self._crear_practica()
        client = _cliente_con_token(self.tutor)

        for campo, valor in (
            ("resultado", "aprobada"),
            ("autor", self.tutor.pk),
            ("autor_id", self.tutor.pk),
            ("fecha", "2026-06-01T10:00:00Z"),
            ("practica_id", practica.pk),
        ):
            resp = self._post(client, practica.pk, {"porcentaje": 80, campo: valor})
            self.assertEqual(resp.status_code, 400)
            body = resp.json()
            self.assertIn(campo, body["errors"])
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_sin_token_o_con_x_rol_responde_401(self):
        practica = self._crear_practica()
        anon = APIClient()

        resp = self._post(anon, practica.pk, {"porcentaje": 80})
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(resp.json()["errors"]["code"], "no_autenticado")

        resp_xrol = cast(
            RespuestaAPI,
            anon.post(
                EVALUACION_URL.format(practica.pk),
                data={"porcentaje": 80},
                format="json",
                HTTP_X_ROL="tutor_academico",
            ),
        )
        self.assertEqual(resp_xrol.status_code, 401)
        self.assertEqual(resp_xrol.json()["errors"]["code"], "no_autenticado")

    def test_roles_fuera_de_alcance_responden_403(self):
        practica = self._crear_practica()
        for actor in (
            self.estudiante,
            self.coordinador,
            self.tutor_entidad,
            self.director,
            self.secretaria,
        ):
            client = _cliente_con_token(actor)
            resp = self._post(client, practica.pk, {"porcentaje": 80})
            self.assertEqual(resp.status_code, 403, f"Falló con rol={actor.rol}")
            self.assertEqual(resp.json()["errors"]["code"], "permiso_denegado")
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_otro_tutor_o_inexistente_responden_mismo_404(self):
        practica = self._crear_practica()
        AsignacionTutor.objects.create(
            practica=practica,
            tutor_academico=self.otro_tutor,
            desde=date(2026, 4, 1),
            hasta=date(2026, 5, 1),
        )
        client_otro = _cliente_con_token(self.otro_tutor)

        resp_ajena = self._post(client_otro, practica.pk, {"porcentaje": 80})
        resp_inexistente = self._post(client_otro, 999999, {"porcentaje": 80})

        self.assertEqual(resp_ajena.status_code, 404)
        self.assertEqual(resp_inexistente.status_code, 404)
        self.assertEqual(resp_ajena.json(), resp_inexistente.json())
        self.assertEqual(resp_ajena.json()["errors"]["code"], "no_encontrado")

    def test_get_no_permitido_405(self):
        practica = self._crear_practica()
        client = _cliente_con_token(self.tutor)
        resp = cast(
            RespuestaAPI, client.get(EVALUACION_URL.format(practica.pk))
        )
        self.assertEqual(resp.status_code, 405)
        self.assertEqual(resp.json()["errors"]["code"], "method_not_allowed")

    def test_ruta_publica_resuelve_en_urlconf_real(self):
        self.assertEqual(
            reverse("practicas-evaluacion", kwargs={"practica_id": 42}),
            "/api/v1/practicas/42/evaluacion/",
        )

    def test_esquema_openapi_documenta_c11(self):
        client = _cliente_con_token(self.tutor)
        resp = cast(RespuestaAPI, client.get("/api/v1/schema/?format=json"))
        self.assertEqual(resp.status_code, 200)
        schema = resp.json()
        ruta = schema["paths"].get("/api/v1/practicas/{practica_id}/evaluacion/")
        self.assertIsNotNone(ruta)
        post_op = ruta["post"]
        self.assertIn("requestBody", post_op)
        for codigo in ("201", "400", "401", "403", "404", "409"):
            self.assertIn(codigo, post_op["responses"])
        componentes = schema.get("components", {}).get("schemas", {})
        self.assertIn("RegistrarEvaluacionFinal", componentes)
        self.assertIn("EvaluacionFinal", componentes)
        self.assertEqual(
            set(componentes["RegistrarEvaluacionFinal"]["properties"]),
            {"porcentaje"},
        )
        self.assertEqual(
            set(componentes["EvaluacionFinal"]["properties"]),
            CAMPOS_EVALUACION,
        )
