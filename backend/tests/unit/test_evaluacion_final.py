"""Pruebas unitarias de EvaluacionFinal y registrar_evaluacion_final (RF-17, C-11).

Verifica las invariantes del modelo (rango [0, 100], coherencia entre porcentaje
y resultado según Art. 339, unicidad por práctica y PROTECT) y todas las reglas
del servicio de dominio: frontera 69,99 % vs 70 %, porcentajes fuera de rango,
práctica laboral sin informe externo, práctica comunitaria sin informe externo,
falta de informe final del estudiante validado, duplicados, actores fuera de
alcance y no mutación del estado ni del historial de la práctica.
"""

import shutil
import tempfile
from datetime import date
from decimal import Decimal
from typing import cast

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase, override_settings

from apps.actividades.models import (
    EvaluacionFinal,
    InformeEstudiante,
    InformeFinal,
    calcular_resultado_evaluacion,
)
from apps.actividades.services import registrar_evaluacion_final
from apps.auditoria.models import HistorialEstado
from apps.carreras.models import Carrera
from apps.entidades.models import EntidadReceptora
from apps.practicas.models import AsignacionTutor, Periodo, Practica
from apps.usuarios.models import Usuario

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


class MediaTemporalMixin:
    @classmethod
    def setUpClass(cls):
        cls._media = tempfile.mkdtemp(prefix="rf17-unit-")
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


class EvaluacionFinalFixturesMixin:
    carrera: Carrera
    entidad: EntidadReceptora
    periodo: Periodo
    estudiante: Usuario
    tutor: Usuario
    otro_tutor: Usuario
    tutor_entidad: Usuario
    coordinador: Usuario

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
        cls.estudiante = _usuario("est_eval", Usuario.Rol.ESTUDIANTE, cls.carrera)
        cls.tutor = _usuario("tut_eval", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera)
        cls.otro_tutor = _usuario(
            "otro_tut_eval", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera
        )
        cls.tutor_entidad = _usuario("ent_eval", Usuario.Rol.TUTOR_ENTIDAD)
        cls.coordinador = _usuario(
            "coord_eval", Usuario.Rol.COORDINADOR, cls.carrera
        )

    def _crear_practica_laboral(
        self,
        *,
        estado=Practica.Estado.EN_REVISION_FINAL,
        con_informe_externo=True,
        estado_informe_estudiante=InformeEstudiante.Estado.VALIDADO,
    ):
        practica = Practica.objects.create(
            estudiante=self.estudiante,
            carrera=self.carrera,
            entidad=self.entidad,
            periodo=self.periodo,
            tipo=Practica.Tipo.LABORAL,
            subtipo=Practica.Subtipo.PRACTICA,
            horas_requeridas=160,
            tutor_entidad=self.tutor_entidad,
            estado=estado,
        )
        AsignacionTutor.objects.create(
            practica=practica,
            tutor_academico=self.tutor,
            desde=date(2026, 4, 1),
        )
        if con_informe_externo:
            InformeFinal.objects.create(
                practica=practica,
                tutor_entidad=self.tutor_entidad,
                contenido="Desempeño satisfactorio durante la práctica.",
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

    def _crear_practica_comunitaria(
        self,
        *,
        estado=Practica.Estado.EN_REVISION_FINAL,
        estado_informe_estudiante=InformeEstudiante.Estado.VALIDADO,
    ):
        practica = Practica.objects.create(
            estudiante=self.estudiante,
            carrera=self.carrera,
            entidad=None,
            periodo=self.periodo,
            tipo=Practica.Tipo.COMUNITARIA,
            proyecto_vinculacion="Alfabetización Digital Rural",
            horas_requeridas=96,
            tutor_entidad=None,
            estado=estado,
        )
        AsignacionTutor.objects.create(
            practica=practica,
            tutor_academico=self.tutor,
            desde=date(2026, 4, 1),
        )
        if estado_informe_estudiante is not None:
            InformeEstudiante.objects.create(
                practica=practica,
                estudiante=self.estudiante,
                version=1,
                estado=estado_informe_estudiante,
                archivo=_pdf("informe-comunitaria.pdf"),
            )
        return practica


class EvaluacionFinalModeloTests(
    MediaTemporalMixin, EvaluacionFinalFixturesMixin, TestCase
):
    def test_calcular_resultado_sigue_regla_70_por_ciento(self):
        self.assertEqual(
            calcular_resultado_evaluacion(Decimal("0")),
            EvaluacionFinal.Resultado.NO_APROBADA,
        )
        self.assertEqual(
            calcular_resultado_evaluacion(Decimal("69.99")),
            EvaluacionFinal.Resultado.NO_APROBADA,
        )
        self.assertEqual(
            calcular_resultado_evaluacion(Decimal("70")),
            EvaluacionFinal.Resultado.APROBADA,
        )
        self.assertEqual(
            calcular_resultado_evaluacion(Decimal("100")),
            EvaluacionFinal.Resultado.APROBADA,
        )

    def test_full_clean_y_guardado_validos_en_fronteras(self):
        p1 = self._crear_practica_laboral()
        e1 = EvaluacionFinal(
            practica=p1,
            porcentaje=Decimal("69.99"),
            resultado=EvaluacionFinal.Resultado.NO_APROBADA,
            autor=self.tutor,
        )
        e1.full_clean()
        e1.save()
        self.assertIn("69.99 %", str(e1))
        self.assertIn("No aprobada", str(e1))
        self.assertIsNotNone(e1.fecha)

        p2 = self._crear_practica_laboral()
        e2 = EvaluacionFinal(
            practica=p2,
            porcentaje=Decimal("70.00"),
            resultado=EvaluacionFinal.Resultado.APROBADA,
            autor=self.tutor,
        )
        e2.full_clean()
        e2.save()
        self.assertEqual(e2.resultado, EvaluacionFinal.Resultado.APROBADA)

    def test_porcentaje_fuera_de_rango_falla_en_full_clean_y_en_bd(self):
        practica = self._crear_practica_laboral()
        for valor, resultado in (
            (Decimal("-0.01"), EvaluacionFinal.Resultado.NO_APROBADA),
            (Decimal("100.01"), EvaluacionFinal.Resultado.APROBADA),
        ):
            ev = EvaluacionFinal(
                practica=practica,
                porcentaje=valor,
                resultado=resultado,
                autor=self.tutor,
            )
            with self.assertRaises(ValidationError) as ctx:
                ev.full_clean()
            self.assertIn("porcentaje", ctx.exception.message_dict)
            with self.assertRaises(IntegrityError):
                with transaction.atomic():
                    EvaluacionFinal.objects.create(
                        practica=practica,
                        porcentaje=valor,
                        resultado=resultado,
                        autor=self.tutor,
                    )

    def test_resultado_incoherente_falla_en_full_clean_y_en_bd(self):
        practica = self._crear_practica_laboral()
        for valor, resultado in (
            (Decimal("69.99"), EvaluacionFinal.Resultado.APROBADA),
            (Decimal("70.00"), EvaluacionFinal.Resultado.NO_APROBADA),
        ):
            ev = EvaluacionFinal(
                practica=practica,
                porcentaje=valor,
                resultado=resultado,
                autor=self.tutor,
            )
            with self.assertRaises(ValidationError) as ctx:
                ev.full_clean()
            self.assertIn("resultado", ctx.exception.message_dict)
            with self.assertRaises(IntegrityError):
                with transaction.atomic():
                    EvaluacionFinal.objects.create(
                        practica=practica,
                        porcentaje=valor,
                        resultado=resultado,
                        autor=self.tutor,
                    )

    def test_unicidad_por_practica_y_protect_en_bd(self):
        practica = self._crear_practica_laboral()
        EvaluacionFinal.objects.create(
            practica=practica,
            porcentaje=Decimal("85.00"),
            resultado=EvaluacionFinal.Resultado.APROBADA,
            autor=self.tutor,
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                EvaluacionFinal.objects.create(
                    practica=practica,
                    porcentaje=Decimal("90.00"),
                    resultado=EvaluacionFinal.Resultado.APROBADA,
                    autor=self.tutor,
                )
        with self.assertRaises(ProtectedError):
            practica.delete()
        with self.assertRaises(ProtectedError):
            self.tutor.delete()


class RegistrarEvaluacionFinalServiceTests(
    MediaTemporalMixin, EvaluacionFinalFixturesMixin, TestCase
):
    def test_70_por_ciento_aprueba_y_no_cambia_estado_ni_historial(self):
        practica = self._crear_practica_laboral()
        historial_antes = HistorialEstado.objects.filter(practica=practica).count()

        evaluacion = registrar_evaluacion_final(
            practica=practica, autor=self.tutor, porcentaje=Decimal("70")
        )

        self.assertEqual(evaluacion.porcentaje, Decimal("70.00"))
        self.assertEqual(evaluacion.resultado, EvaluacionFinal.Resultado.APROBADA)
        self.assertEqual(evaluacion.autor_id, self.tutor.pk)
        self.assertIsNotNone(evaluacion.fecha)
        practica.refresh_from_db()
        self.assertEqual(practica.estado, Practica.Estado.EN_REVISION_FINAL)
        self.assertEqual(
            HistorialEstado.objects.filter(practica=practica).count(),
            historial_antes,
        )

    def test_69_99_por_ciento_no_aprueba(self):
        practica = self._crear_practica_laboral()
        evaluacion = registrar_evaluacion_final(
            practica=practica, autor=self.tutor, porcentaje="69.99"
        )
        self.assertEqual(evaluacion.porcentaje, Decimal("69.99"))
        self.assertEqual(evaluacion.resultado, EvaluacionFinal.Resultado.NO_APROBADA)
        self.assertEqual(evaluacion.autor_id, self.tutor.pk)

    def test_comunitaria_sin_informe_vinculacion_se_rechaza_sin_crear_evaluacion(self):
        practica = self._crear_practica_comunitaria()
        with self.assertRaises(ValidationError) as ctx:
            registrar_evaluacion_final(
                practica=practica, autor=self.tutor, porcentaje=85
            )
        self.assertIn("informe_externo", ctx.exception.message_dict)
        self.assertIn(
            "proyecto de vinculación", ctx.exception.message_dict["informe_externo"][0]
        )
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_laboral_sin_informe_externo_se_rechaza(self):
        practica = self._crear_practica_laboral(con_informe_externo=False)
        with self.assertRaises(ValidationError) as ctx:
            registrar_evaluacion_final(
                practica=practica, autor=self.tutor, porcentaje=80
            )
        self.assertIn("informe_externo", ctx.exception.message_dict)
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_sin_informe_estudiante_validado_se_rechaza(self):
        for estado_inf in (
            None,
            InformeEstudiante.Estado.EN_REVISION,
            InformeEstudiante.Estado.DEVUELTO,
        ):
            practica = self._crear_practica_laboral(
                estado_informe_estudiante=estado_inf
            )
            with self.assertRaises(ValidationError) as ctx:
                registrar_evaluacion_final(
                    practica=practica, autor=self.tutor, porcentaje=80
                )
            self.assertIn("informe_estudiante", ctx.exception.message_dict)

    def test_ultima_version_informe_estudiante_manda(self):
        practica = self._crear_practica_laboral(
            estado_informe_estudiante=InformeEstudiante.Estado.DEVUELTO
        )
        InformeEstudiante.objects.create(
            practica=practica,
            estudiante=self.estudiante,
            version=2,
            estado=InformeEstudiante.Estado.VALIDADO,
            archivo=_pdf("v2.pdf"),
        )
        evaluacion = registrar_evaluacion_final(
            practica=practica, autor=self.tutor, porcentaje=Decimal("75.50")
        )
        self.assertEqual(evaluacion.resultado, EvaluacionFinal.Resultado.APROBADA)

    def test_porcentajes_invalidos_y_fuera_de_rango_se_rechazan(self):
        practica = self._crear_practica_laboral()
        invalidos = (
            Decimal("-0.01"),
            Decimal("100.01"),
            150,
            Decimal("69.995"),
            True,
            False,
            None,
            "setenta",
            Decimal("NaN"),
            Decimal("Infinity"),
        )
        for valor in invalidos:
            with self.assertRaises(ValidationError) as ctx:
                registrar_evaluacion_final(
                    practica=practica, autor=self.tutor, porcentaje=valor
                )
            self.assertIn("porcentaje", ctx.exception.message_dict)
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)

    def test_evaluacion_duplicada_se_rechaza(self):
        practica = self._crear_practica_laboral()
        registrar_evaluacion_final(practica=practica, autor=self.tutor, porcentaje=70)
        with self.assertRaises(ValidationError) as ctx:
            registrar_evaluacion_final(
                practica=practica, autor=self.tutor, porcentaje=90
            )
        self.assertIn("evaluacion", ctx.exception.message_dict)
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 1)

    def test_practica_fuera_de_revision_final_se_rechaza(self):
        for estado in (
            Practica.Estado.ASIGNADA,
            Practica.Estado.EN_CURSO,
            Practica.Estado.SUSPENDIDA,
            Practica.Estado.CERRADA,
            Practica.Estado.CANCELADA,
        ):
            practica = self._crear_practica_laboral(estado=estado)
            with self.assertRaises(ValidationError) as ctx:
                registrar_evaluacion_final(
                    practica=practica, autor=self.tutor, porcentaje=80
                )
            self.assertIn("estado", ctx.exception.message_dict)

    def test_actores_fuera_de_alcance_son_rechazados(self):
        practica = self._crear_practica_laboral()
        inactivo = _usuario(
            "tut_inactivo", Usuario.Rol.TUTOR_ACADEMICO, self.carrera, is_active=False
        )
        AsignacionTutor.objects.create(
            practica=practica,
            tutor_academico=self.otro_tutor,
            desde=date(2026, 4, 1),
            hasta=date(2026, 5, 1),
        )
        for actor in (
            self.estudiante,
            self.coordinador,
            self.tutor_entidad,
            self.otro_tutor,
            inactivo,
            Usuario(username="sin_guardar", rol=Usuario.Rol.TUTOR_ACADEMICO),
        ):
            with self.assertRaises(ValidationError) as ctx:
                registrar_evaluacion_final(
                    practica=practica, autor=actor, porcentaje=80
                )
            self.assertIn("autor", ctx.exception.message_dict)
        self.assertEqual(EvaluacionFinal.objects.filter(practica=practica).count(), 0)
