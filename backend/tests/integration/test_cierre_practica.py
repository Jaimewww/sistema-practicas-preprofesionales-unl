"""Pruebas de integración y contrato OpenAPI de POST /api/v1/practicas/<id>/cierre/ (RF-09, #204).

Ejecuta sobre el URLConf real (`config.urls`): verifica cierre laboral válido
(conservando evaluación aprobada y no aprobada), historial de estado, cada
requisito faltante (incluido el bloqueo de modalidad comunitaria por P-01),
reintento sobre práctica ya cerrada, aislamiento por carrera y roles con JWT,
validación estricta del cuerpo y presencia en `/api/v1/schema/`.
"""

import shutil
import tempfile
from datetime import date
from decimal import Decimal
from typing import cast

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.actividades.models import (
    EvaluacionFinal,
    InformeEstudiante,
    InformeFinal,
    calcular_resultado_evaluacion,
)
from apps.auditoria.models import HistorialEstado
from apps.carreras.models import Carrera
from apps.entidades.models import EntidadReceptora
from apps.practicas.models import AsignacionTutor, Periodo, Practica
from apps.reportes.models import ReporteSemanal
from apps.usuarios.models import Usuario

PDF = b"%PDF-1.4\n% informe final estudiante\n"


def _pdf(nombre="informe-final.pdf"):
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


def _cliente_jwt(usuario):
    cliente = APIClient()
    token = str(RefreshToken.for_user(usuario).access_token)
    cliente.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return cliente


class CierrePracticaApiTests(TestCase):
    carrera: Carrera
    otra_carrera: Carrera
    entidad: EntidadReceptora
    periodo: Periodo
    estudiante: Usuario
    tutor: Usuario
    tutor_entidad: Usuario
    coordinador: Usuario
    otro_coordinador: Usuario
    director: Usuario
    secretaria: Usuario

    @classmethod
    def setUpClass(cls):
        cls._media = tempfile.mkdtemp(prefix="rf09-int-")
        cls._override = override_settings(MEDIA_ROOT=cls._media)
        cls._override.enable()
        cast(type[TestCase], super()).setUpClass()

    @classmethod
    def tearDownClass(cls):
        try:
            cast(type[TestCase], super()).tearDownClass()
        finally:
            cls._override.disable()
            shutil.rmtree(cls._media, ignore_errors=True)

    @classmethod
    def setUpTestData(cls):
        cls.carrera = Carrera.objects.create(
            codigo="ING-SIS", nombre="Ingeniería de Sistemas"
        )
        cls.otra_carrera = Carrera.objects.create(
            codigo="ING-IND", nombre="Ingeniería Industrial"
        )
        cls.entidad = EntidadReceptora.objects.create(nombre="GAD Loja")
        cls.periodo = Periodo.objects.create(
            nombre="2026-1",
            fecha_inicio=date(2026, 4, 1),
            fecha_fin=date(2026, 8, 31),
        )
        cls.estudiante = _usuario("est_cierre_api", Usuario.Rol.ESTUDIANTE, cls.carrera)
        cls.tutor = _usuario("tut_cierre_api", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera)
        cls.tutor_entidad = _usuario("ent_cierre_api", Usuario.Rol.TUTOR_ENTIDAD)
        cls.coordinador = _usuario(
            "coord_cierre_api", Usuario.Rol.COORDINADOR, cls.carrera
        )
        cls.otro_coordinador = _usuario(
            "coord_otra_api", Usuario.Rol.COORDINADOR, cls.otra_carrera
        )
        cls.director = _usuario("dir_cierre_api", Usuario.Rol.DIRECTOR, cls.carrera)
        cls.secretaria = _usuario(
            "sec_cierre_api", Usuario.Rol.SECRETARIA, cls.carrera
        )

    def _url(self, practica_id):
        return f"/api/v1/practicas/{practica_id}/cierre/"

    def _crear_practica(
        self,
        *,
        tipo=Practica.Tipo.LABORAL,
        estado=Practica.Estado.EN_REVISION_FINAL,
        horas_requeridas=80,
        horas_validadas=80,
        horas_en_revision=0,
        estado_informe_estudiante=InformeEstudiante.Estado.VALIDADO,
        con_informe_externo=True,
        porcentaje_evaluacion=Decimal("82.50"),
    ):
        practica = Practica.objects.create(
            estudiante=self.estudiante,
            carrera=self.carrera,
            entidad=self.entidad if tipo == Practica.Tipo.LABORAL else None,
            periodo=self.periodo,
            tipo=tipo,
            subtipo=Practica.Subtipo.PRACTICA if tipo == Practica.Tipo.LABORAL else "",
            proyecto_vinculacion=(
                "Proyecto Vinculación" if tipo == Practica.Tipo.COMUNITARIA else ""
            ),
            horas_requeridas=horas_requeridas,
            tutor_entidad=self.tutor_entidad if tipo == Practica.Tipo.LABORAL else None,
            estado=estado,
        )
        AsignacionTutor.objects.create(
            practica=practica,
            tutor_academico=self.tutor,
            desde=date(2026, 4, 1),
        )
        semana = 1
        restante = horas_validadas
        while restante > 0:
            tramo = min(restante, 40)
            ReporteSemanal.objects.create(
                practica=practica,
                semana=semana,
                horas_reportadas=tramo,
                estado=ReporteSemanal.Estado.VALIDADO,
            )
            restante -= tramo
            semana += 1
        if horas_en_revision > 0:
            ReporteSemanal.objects.create(
                practica=practica,
                semana=semana,
                horas_reportadas=horas_en_revision,
                estado=ReporteSemanal.Estado.EN_REVISION,
            )
        if estado_informe_estudiante is not None:
            InformeEstudiante.objects.create(
                practica=practica,
                estudiante=self.estudiante,
                version=1,
                archivo=_pdf(),
                estado=estado_informe_estudiante,
            )
        if con_informe_externo and tipo == Practica.Tipo.LABORAL:
            InformeFinal.objects.create(
                practica=practica,
                tutor_entidad=self.tutor_entidad,
                contenido="Valoración favorable de cierre.",
            )
        if porcentaje_evaluacion is not None:
            EvaluacionFinal.objects.create(
                practica=practica,
                porcentaje=porcentaje_evaluacion,
                resultado=calcular_resultado_evaluacion(porcentaje_evaluacion),
                autor=self.tutor,
            )
        return practica

    def test_cierre_laboral_valido_aprobada_200_y_historial(self):
        practica = self._crear_practica(porcentaje_evaluacion=Decimal("82.50"))
        resp = _cliente_jwt(self.coordinador).post(self._url(practica.pk))

        self.assertEqual(resp.status_code, 200)
        cuerpo = resp.json()
        self.assertTrue(cuerpo["success"])
        self.assertEqual(cuerpo["data"]["id"], practica.pk)
        self.assertEqual(cuerpo["data"]["estado"], Practica.Estado.CERRADA)
        self.assertEqual(cuerpo["data"]["evaluacion"]["porcentaje"], "82.50")
        self.assertEqual(cuerpo["data"]["evaluacion"]["resultado"], "aprobada")

        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.CERRADA)
        historial = list(HistorialEstado.objects.filter(practica=practica))
        self.assertEqual(len(historial), 1)
        self.assertEqual(
            (historial[0].estado_anterior, historial[0].estado_nuevo),
            (Practica.Estado.EN_REVISION_FINAL, Practica.Estado.CERRADA),
        )
        self.assertEqual(historial[0].autor_id, self.coordinador.pk)

    def test_cierre_laboral_valido_conserva_no_aprobada(self):
        practica = self._crear_practica(porcentaje_evaluacion=Decimal("69.99"))
        resp = _cliente_jwt(self.coordinador).post(self._url(practica.pk))

        self.assertEqual(resp.status_code, 200)
        datos = resp.json()["data"]
        self.assertEqual(datos["estado"], Practica.Estado.CERRADA)
        self.assertEqual(datos["evaluacion"]["porcentaje"], "69.99")
        self.assertEqual(datos["evaluacion"]["resultado"], "no_aprobada")

    def test_segundo_cierre_devuelve_409_sin_duplicar_historial(self):
        practica = self._crear_practica()
        cliente = _cliente_jwt(self.coordinador)
        self.assertEqual(cliente.post(self._url(practica.pk)).status_code, 200)

        resp = cliente.post(self._url(practica.pk))
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(
            resp.json()["errors"]["code"], "practica_no_en_revision_final"
        )
        self.assertEqual(HistorialEstado.objects.filter(practica=practica).count(), 1)

    def test_409_por_cada_requisito_faltante_sin_efectos(self):
        casos = [
            (
                "horas_validadas",
                {"horas_requeridas": 80, "horas_validadas": 40, "horas_en_revision": 40},
            ),
            ("informe_estudiante", {"estado_informe_estudiante": None}),
            (
                "informe_estudiante",
                {"estado_informe_estudiante": InformeEstudiante.Estado.EN_REVISION},
            ),
            (
                "informe_estudiante",
                {"estado_informe_estudiante": InformeEstudiante.Estado.DEVUELTO},
            ),
            ("informe_externo", {"con_informe_externo": False}),
            (
                "informe_externo",
                {"tipo": Practica.Tipo.COMUNITARIA, "con_informe_externo": False},
            ),
            ("evaluacion_final", {"porcentaje_evaluacion": None}),
        ]
        cliente = _cliente_jwt(self.coordinador)
        for clave_esperada, kwargs in casos:
            with self.subTest(clave=clave_esperada, kwargs=kwargs):
                practica = self._crear_practica(**kwargs)
                resp = cliente.post(self._url(practica.pk))
                self.assertEqual(resp.status_code, 409)
                errores = resp.json()["errors"]
                self.assertEqual(errores["code"], "requisitos_cierre_incompletos")
                self.assertIn(clave_esperada, errores["faltantes"])
                practica.refresh_from_db()
                self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)
                self.assertEqual(
                    HistorialEstado.objects.filter(practica=practica).count(), 0
                )

    def test_409_cuando_practica_no_esta_en_revision_final(self):
        cliente = _cliente_jwt(self.coordinador)
        for estado in (
            Practica.Estado.ASIGNADA,
            Practica.Estado.EN_CURSO,
            Practica.Estado.SUSPENDIDA,
            Practica.Estado.CANCELADA,
        ):
            with self.subTest(estado=estado):
                practica = self._crear_practica(estado=estado)
                resp = cliente.post(self._url(practica.pk))
                self.assertEqual(resp.status_code, 409)
                self.assertEqual(
                    resp.json()["errors"]["code"], "practica_no_en_revision_final"
                )
                practica.refresh_from_db()
                self.assertEqual(practica.estado, estado)
                self.assertEqual(
                    HistorialEstado.objects.filter(practica=practica).count(), 0
                )

    def test_401_sin_token_y_con_cuenta_inactiva(self):
        practica = self._crear_practica()
        resp = APIClient().post(self._url(practica.pk))
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(resp.json()["errors"]["code"], "no_autenticado")

        inactivo = _usuario(
            "coord_inactivo_api",
            Usuario.Rol.COORDINADOR,
            self.carrera,
            is_active=False,
        )
        resp_inactivo = _cliente_jwt(inactivo).post(self._url(practica.pk))
        self.assertEqual(resp_inactivo.status_code, 401)
        self.assertEqual(resp_inactivo.json()["errors"]["code"], "no_autenticado")

    def test_403_para_roles_ajenos_al_coordinador(self):
        practica = self._crear_practica()
        for actor in (
            self.estudiante,
            self.tutor,
            self.tutor_entidad,
            self.director,
            self.secretaria,
        ):
            with self.subTest(rol=actor.rol):
                resp = _cliente_jwt(actor).post(self._url(practica.pk))
                self.assertEqual(resp.status_code, 403)
                self.assertEqual(resp.json()["errors"]["code"], "permiso_denegado")
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)

    def test_404_indistinguible_entre_otra_carrera_e_inexistente(self):
        practica = self._crear_practica()
        cliente_ajeno = _cliente_jwt(self.otro_coordinador)

        resp_ajena = cliente_ajeno.post(
            self._url(practica.pk), data={"extra": "x"}, format="json"
        )
        resp_inexistente = cliente_ajeno.post(
            self._url(999999), data={"extra": "x"}, format="json"
        )
        self.assertEqual(resp_ajena.status_code, 404)
        self.assertEqual(resp_inexistente.status_code, 404)
        self.assertEqual(resp_ajena.json(), resp_inexistente.json())
        self.assertEqual(resp_ajena.json()["errors"]["code"], "no_encontrado")
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)

    def test_400_si_se_envian_campos_no_admitidos(self):
        practica = self._crear_practica()
        resp = _cliente_jwt(self.coordinador).post(
            self._url(practica.pk),
            data={"estado": "cerrada"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("estado", resp.json()["errors"])
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)

    def test_esquema_openapi_publica_ruta_cierre(self):
        resp = _cliente_jwt(self.coordinador).get("/api/v1/schema/?format=json")
        self.assertEqual(resp.status_code, 200)
        caminos = resp.json()["paths"]
        ruta = "/api/v1/practicas/{practica_id}/cierre/"
        self.assertIn(ruta, caminos)
        operacion = caminos[ruta]["post"]
        for codigo in ("200", "400", "401", "403", "404", "409"):
            self.assertIn(codigo, operacion["responses"])
