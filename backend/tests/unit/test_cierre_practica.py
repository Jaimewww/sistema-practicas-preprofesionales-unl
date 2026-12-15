"""Pruebas unitarias de cerrar_practica (RF-09, #204).

Verifica el guard condicionado de cierre: horas requeridas validadas, informe
final del estudiante validado, informe externo (sin omitirlo en comunitaria por
P-01), evaluación final conservando aprobada y no_aprobada, transición única en
HistorialEstado, ausencia de efectos ante rechazos y ámbito por carrera.
"""

import shutil
import tempfile
from datetime import date
from decimal import Decimal
from typing import cast

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from apps.actividades.models import (
    EvaluacionFinal,
    InformeEstudiante,
    InformeFinal,
    calcular_resultado_evaluacion,
)
from apps.auditoria.models import HistorialEstado
from apps.carreras.models import Carrera
from apps.entidades.models import EntidadReceptora
from apps.practicas.models import Periodo, Practica
from apps.practicas.services import cerrar_practica
from apps.reportes.models import ReporteSemanal
from apps.usuarios.models import Usuario

PDF = b"%PDF-1.4\n% documento de cierre\n"


def _pdf(nombre="informe.pdf"):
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


class CierrePracticaServiceTests(TestCase):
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

    @classmethod
    def setUpClass(cls):
        cls._media = tempfile.mkdtemp(prefix="rf09-unit-")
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
            codigo="ING-TEL", nombre="Telecomunicaciones"
        )
        cls.entidad = EntidadReceptora.objects.create(nombre="GAD Loja")
        cls.periodo = Periodo.objects.create(
            nombre="2026-1",
            fecha_inicio=date(2026, 4, 1),
            fecha_fin=date(2026, 8, 31),
        )
        cls.estudiante = _usuario("est_cierre", Usuario.Rol.ESTUDIANTE, cls.carrera)
        cls.tutor = _usuario("tut_cierre", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera)
        cls.tutor_entidad = _usuario("ent_cierre", Usuario.Rol.TUTOR_ENTIDAD)
        cls.coordinador = _usuario(
            "coord_cierre", Usuario.Rol.COORDINADOR, cls.carrera
        )
        cls.otro_coordinador = _usuario(
            "coord_otra", Usuario.Rol.COORDINADOR, cls.otra_carrera
        )
        cls.director = _usuario("dir_cierre", Usuario.Rol.DIRECTOR, cls.carrera)

    def _crear_practica(
        self,
        *,
        tipo=Practica.Tipo.LABORAL,
        subtipo=Practica.Subtipo.PRACTICA,
        estado=Practica.Estado.EN_REVISION_FINAL,
        horas_requeridas=80,
        horas_validadas=80,
        horas_en_revision=0,
        estado_informe_estudiante=InformeEstudiante.Estado.VALIDADO,
        con_informe_externo=True,
        porcentaje_evaluacion=Decimal("85.00"),
    ):
        practica = Practica.objects.create(
            estudiante=self.estudiante,
            carrera=self.carrera,
            entidad=self.entidad if tipo == Practica.Tipo.LABORAL else None,
            periodo=self.periodo,
            tipo=tipo,
            subtipo=subtipo if tipo == Practica.Tipo.LABORAL else "",
            proyecto_vinculacion=(
                "Proyecto Vinculación" if tipo == Practica.Tipo.COMUNITARIA else ""
            ),
            horas_requeridas=horas_requeridas,
            tutor_entidad=self.tutor_entidad if tipo == Practica.Tipo.LABORAL else None,
            estado=estado,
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
                contenido="Desempeño satisfactorio en la entidad.",
            )
        if porcentaje_evaluacion is not None:
            EvaluacionFinal.objects.create(
                practica=practica,
                porcentaje=porcentaje_evaluacion,
                resultado=calcular_resultado_evaluacion(porcentaje_evaluacion),
                autor=self.tutor,
            )
        return practica

    def test_cierre_laboral_valido_cambia_estado_registra_historial_y_conserva_aprobada(
        self,
    ):
        practica = self._crear_practica(porcentaje_evaluacion=Decimal("85.00"))
        cerrada = cerrar_practica(practica=practica, autor=self.coordinador)

        self.assertEqual(cerrada.estado, Practica.Estado.CERRADA)
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.CERRADA)
        evaluacion = EvaluacionFinal.objects.get(practica=practica)
        self.assertEqual(evaluacion.porcentaje, Decimal("85.00"))
        self.assertEqual(evaluacion.resultado, EvaluacionFinal.Resultado.APROBADA)
        historial = list(HistorialEstado.objects.filter(practica=practica))
        self.assertEqual(len(historial), 1)
        self.assertEqual(
            historial[0].estado_anterior, Practica.Estado.EN_REVISION_FINAL
        )
        self.assertEqual(historial[0].estado_nuevo, Practica.Estado.CERRADA)
        self.assertEqual(historial[0].autor_id, self.coordinador.pk)

    def test_cierre_laboral_valido_conserva_evaluacion_no_aprobada(self):
        practica = self._crear_practica(porcentaje_evaluacion=Decimal("69.99"))
        cerrada = cerrar_practica(practica=practica, autor=self.coordinador)

        self.assertEqual(cerrada.estado, Practica.Estado.CERRADA)
        evaluacion = EvaluacionFinal.objects.get(practica=practica)
        self.assertEqual(evaluacion.porcentaje, Decimal("69.99"))
        self.assertEqual(evaluacion.resultado, EvaluacionFinal.Resultado.NO_APROBADA)

    def test_rechaza_sin_horas_validadas_suficientes_aunque_haya_en_revision(self):
        practica = self._crear_practica(
            horas_requeridas=80, horas_validadas=40, horas_en_revision=40
        )
        with self.assertRaises(ValidationError) as ctx:
            cerrar_practica(practica=practica, autor=self.coordinador)
        self.assertIn("horas_validadas", ctx.exception.message_dict)
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)
        self.assertEqual(HistorialEstado.objects.filter(practica=practica).count(), 0)

    def test_rechaza_sin_informe_estudiante_validado(self):
        for estado_inf in (
            None,
            InformeEstudiante.Estado.EN_REVISION,
            InformeEstudiante.Estado.DEVUELTO,
        ):
            with self.subTest(estado_informe=estado_inf):
                practica = self._crear_practica(estado_informe_estudiante=estado_inf)
                with self.assertRaises(ValidationError) as ctx:
                    cerrar_practica(practica=practica, autor=self.coordinador)
                self.assertIn("informe_estudiante", ctx.exception.message_dict)
                practica.refresh_from_db()
                self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)
                self.assertEqual(
                    HistorialEstado.objects.filter(practica=practica).count(), 0
                )

    def test_rechaza_laboral_sin_informe_externo(self):
        practica = self._crear_practica(con_informe_externo=False)
        with self.assertRaises(ValidationError) as ctx:
            cerrar_practica(practica=practica, autor=self.coordinador)
        self.assertIn("informe_externo", ctx.exception.message_dict)
        self.assertIn("tutor de la entidad", ctx.exception.message_dict["informe_externo"][0])
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)

    def test_comunitaria_no_omite_informe_externo_bloqueo_p01(self):
        practica = self._crear_practica(
            tipo=Practica.Tipo.COMUNITARIA,
            con_informe_externo=False,
        )
        with self.assertRaises(ValidationError) as ctx:
            cerrar_practica(practica=practica, autor=self.coordinador)
        self.assertIn("informe_externo", ctx.exception.message_dict)
        self.assertIn("vinculación", ctx.exception.message_dict["informe_externo"][0])
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)
        self.assertEqual(HistorialEstado.objects.filter(practica=practica).count(), 0)

    def test_rechaza_sin_evaluacion_final(self):
        practica = self._crear_practica(porcentaje_evaluacion=None)
        with self.assertRaises(ValidationError) as ctx:
            cerrar_practica(practica=practica, autor=self.coordinador)
        self.assertIn("evaluacion_final", ctx.exception.message_dict)
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)

    def test_reporta_todos_los_requisitos_faltantes_a_la_vez(self):
        practica = self._crear_practica(
            horas_validadas=0,
            estado_informe_estudiante=None,
            con_informe_externo=False,
            porcentaje_evaluacion=None,
        )
        with self.assertRaises(ValidationError) as ctx:
            cerrar_practica(practica=practica, autor=self.coordinador)
        self.assertEqual(
            set(ctx.exception.message_dict),
            {
                "horas_validadas",
                "informe_estudiante",
                "informe_externo",
                "evaluacion_final",
            },
        )
        self.assertEqual(HistorialEstado.objects.filter(practica=practica).count(), 0)

    def test_rechaza_estados_distintos_de_en_revision_final_y_cierre_repetido(self):
        for estado in (
            Practica.Estado.ASIGNADA,
            Practica.Estado.EN_CURSO,
            Practica.Estado.SUSPENDIDA,
            Practica.Estado.CANCELADA,
            Practica.Estado.CERRADA,
        ):
            with self.subTest(estado=estado):
                practica = self._crear_practica(estado=estado)
                with self.assertRaises(ValidationError) as ctx:
                    cerrar_practica(practica=practica, autor=self.coordinador)
                self.assertIn("estado", ctx.exception.message_dict)

    def test_rechaza_otros_roles_otra_carrera_y_coordinador_inactivo(self):
        practica = self._crear_practica()
        for actor in (self.estudiante, self.tutor, self.director, self.otro_coordinador):
            with self.subTest(actor=actor.username):
                with self.assertRaises(ValidationError) as ctx:
                    cerrar_practica(practica=practica, autor=actor)
                self.assertIn("autor", ctx.exception.message_dict)

        inactivo = _usuario(
            "coord_inactivo", Usuario.Rol.COORDINADOR, self.carrera, is_active=False
        )
        with self.assertRaises(ValidationError) as ctx:
            cerrar_practica(practica=practica, autor=inactivo)
        self.assertIn("autor", ctx.exception.message_dict)
