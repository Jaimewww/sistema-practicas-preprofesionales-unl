"""Incumplimiento reportado por el tutor de entidad y su alerta real (RF-07, RF-18).

``POST /api/v1/practicas/{id}/incumplimientos/`` persiste el reporte y deja una
alerta ``incumplimiento`` que solo el tutor académico asignado consulta en
``GET /api/v1/alertas/``. Un rechazo no escribe reporte ni alerta.
"""

from datetime import date

from django.test import TestCase

from apps.actividades.models import IncumplimientoReportado
from apps.actividades.services import (
    MENSAJE_INCUMPLIMIENTO_TERMINAL,
    MENSAJE_TUTOR_ENTIDAD_INCUMPLIMIENTO,
)
from apps.alertas.models import Alerta
from apps.practicas.models import AsignacionTutor, Practica
from apps.usuarios.models import Usuario
from tests.integration.test_reportes_flujo import crear_usuario
from tests.integration.test_tutor_entidad import TutorEntidadFixturesMixin

INCUMPLIMIENTO = "/api/v1/practicas/{}/incumplimientos/"
ALERTAS = "/api/v1/alertas/"
CAMPOS = {"id", "practica_id", "tutor_entidad_id", "descripcion", "fecha"}
DESCRIPCION = "El practicante no se presentó a su turno durante tres días."
MENSAJE_DESCRIPCION = "Describa el incumplimiento."
MENSAJE_DESCRIPCION_LARGA = "La descripción no puede superar 2000 caracteres."


class IncumplimientoFixturesMixin(TutorEntidadFixturesMixin):
    def reportar(self, actor, practica=None, datos=None):
        objetivo = self.practica if practica is None else practica
        return self.cliente(actor).post(
            INCUMPLIMIENTO.format(getattr(objetivo, "pk", objetivo)),
            {"descripcion": DESCRIPCION} if datos is None else datos,
            format="json",
        )

    def alertas_de(self, actor):
        return self.assertExito(self.cliente(actor).get(ALERTAS))

    def escrituras(self):
        return (
            IncumplimientoReportado.objects.count(),
            tuple(Alerta.objects.order_by("pk").values_list("pk", "tipo", "atendida")),
        )


class ReporteDeIncumplimientoTests(IncumplimientoFixturesMixin, TestCase):
    def test_el_tutor_de_entidad_reporta_y_queda_persistido(self):
        data = self.assertExito(self.reportar(self.externo))

        self.assertEqual(set(data), CAMPOS)
        guardado = IncumplimientoReportado.objects.get()
        self.assertEqual(guardado.pk, data["id"])
        self.assertEqual(guardado.practica_id, self.practica.pk)
        self.assertEqual(guardado.tutor_entidad_id, self.externo.pk)
        self.assertEqual(guardado.descripcion, DESCRIPCION)

    def test_el_reporte_no_cambia_el_estado_de_la_practica(self):
        self.assertExito(self.reportar(self.externo))

        self.assertEqual(
            Practica.objects.get(pk=self.practica.pk).estado, Practica.Estado.EN_CURSO
        )

    def test_la_descripcion_se_guarda_sin_espacios_laterales(self):
        self.assertExito(
            self.reportar(self.externo, datos={"descripcion": f"  {DESCRIPCION}  "})
        )

        self.assertEqual(IncumplimientoReportado.objects.get().descripcion, DESCRIPCION)

    def test_un_segundo_reporte_se_conserva_y_reutiliza_la_alerta_activa(self):
        self.assertExito(self.reportar(self.externo))
        self.assertExito(
            self.reportar(self.externo, datos={"descripcion": "Otro hecho."})
        )

        self.assertEqual(IncumplimientoReportado.objects.count(), 2)
        self.assertEqual(
            Alerta.objects.filter(tipo=Alerta.Tipo.INCUMPLIMIENTO).count(), 1
        )


class DescripcionInvalidaTests(IncumplimientoFixturesMixin, TestCase):
    def test_descripcion_ausente_en_blanco_o_nula_responde_400_sin_escribir(self):
        for datos in (
            {},
            {"descripcion": ""},
            {"descripcion": "   "},
            {"descripcion": None},
        ):
            with self.subTest(datos=datos):
                antes = self.escrituras()

                self.assertRechazo(
                    self.reportar(self.externo, datos=datos),
                    400,
                    "Datos inválidos.",
                    {"descripcion": [MENSAJE_DESCRIPCION]},
                )
                self.assertEqual(self.escrituras(), antes)

    def test_descripcion_de_mas_de_2000_caracteres_responde_400_sin_escribir(self):
        antes = self.escrituras()

        self.assertRechazo(
            self.reportar(self.externo, datos={"descripcion": "x" * 2001}),
            400,
            "Datos inválidos.",
            {"descripcion": [MENSAJE_DESCRIPCION_LARGA]},
        )
        self.assertEqual(self.escrituras(), antes)

    def test_descripcion_de_2000_caracteres_se_acepta(self):
        self.assertExito(self.reportar(self.externo, datos={"descripcion": "x" * 2000}))


class PermisosDelReporteTests(IncumplimientoFixturesMixin, TestCase):
    def assertSinEscrituraTras(self, respuesta, estado, mensaje, errores, antes):
        self.assertRechazo(respuesta, estado, mensaje, errores)
        self.assertEqual(self.escrituras(), antes)

    def test_un_tutor_de_entidad_ajeno_recibe_403_sin_escribir(self):
        antes = self.escrituras()

        self.assertSinEscrituraTras(
            self.reportar(self.otro_externo),
            403,
            "Permiso denegado.",
            {
                "detail": MENSAJE_TUTOR_ENTIDAD_INCUMPLIMIENTO,
                "code": "permiso_denegado",
            },
            antes,
        )

    def test_los_otros_roles_reciben_403_sin_escribir(self):
        for actor in (self.estudiante, self.tutor, self.coordinador):
            with self.subTest(rol=actor.rol):
                antes = self.escrituras()

                respuesta = self.reportar(actor)

                self.assertEqual(respuesta.status_code, 403)
                self.assertEqual(self.escrituras(), antes)

    def test_una_practica_comunitaria_responde_403_sin_escribir(self):
        antes = self.escrituras()

        respuesta = self.reportar(self.externo, practica=self.comunitaria)

        self.assertEqual(respuesta.status_code, 403)
        self.assertEqual(self.escrituras(), antes)

    def test_una_practica_inexistente_responde_404_sin_escribir(self):
        antes = self.escrituras()

        respuesta = self.reportar(self.externo, practica=999999)

        self.assertEqual(respuesta.status_code, 404)
        self.assertEqual(self.escrituras(), antes)

    def test_sin_autenticar_responde_401_sin_escribir(self):
        antes = self.escrituras()

        respuesta = self.client.post(
            INCUMPLIMIENTO.format(self.practica.pk),
            {"descripcion": DESCRIPCION},
            content_type="application/json",
        )

        self.assertEqual(respuesta.status_code, 401)
        self.assertEqual(self.escrituras(), antes)

    def test_una_practica_cerrada_o_cancelada_responde_409_sin_escribir(self):
        for terminal in (self.cerrada, self.cancelada):
            with self.subTest(estado=terminal.estado):
                Practica.objects.filter(pk=terminal.pk).update(
                    tutor_entidad=self.externo
                )
                antes = self.escrituras()

                self.assertSinEscrituraTras(
                    self.reportar(self.externo, practica=terminal),
                    409,
                    "Solicitud inválida.",
                    {
                        "detail": MENSAJE_INCUMPLIMIENTO_TERMINAL,
                        "code": "practica_terminal",
                    },
                    antes,
                )


class AlertaDeIncumplimientoTests(IncumplimientoFixturesMixin, TestCase):
    def test_el_tutor_academico_asignado_la_consulta_en_la_api_de_alertas(self):
        self.assertEqual(self.alertas_de(self.tutor), [])

        self.assertExito(self.reportar(self.externo))

        alerta = Alerta.objects.get(tipo=Alerta.Tipo.INCUMPLIMIENTO)
        self.assertEqual(alerta.practica_id, self.practica.pk)
        self.assertFalse(alerta.atendida)
        self.assertEqual(
            self.alertas_de(self.tutor),
            [
                {
                    "id": alerta.pk,
                    "tipo": "incumplimiento",
                    "practica_id": self.practica.pk,
                    "fecha": alerta.fecha.isoformat(),
                }
            ],
        )

    def test_un_tutor_academico_sin_asignacion_a_la_practica_no_la_ve(self):
        ajeno = crear_usuario(
            "tutor_sin_asignacion", Usuario.Rol.TUTOR_ACADEMICO, self.carrera
        )

        self.assertExito(self.reportar(self.externo))

        self.assertEqual(self.alertas_de(ajeno), [])

    def test_el_tutor_asignado_a_otra_practica_no_ve_la_alerta_ajena(self):
        otro = crear_usuario(
            "otro_academico", Usuario.Rol.TUTOR_ACADEMICO, self.carrera
        )
        AsignacionTutor.objects.create(
            practica=self.ayudantia, tutor_academico=otro, desde=date(2026, 1, 1)
        )

        self.assertExito(self.reportar(self.externo))

        self.assertEqual(self.alertas_de(otro), [])
        self.assertEqual(len(self.alertas_de(self.tutor)), 1)

    def test_el_tutor_con_asignacion_cerrada_ya_no_recibe_la_alerta(self):
        AsignacionTutor.objects.filter(practica=self.practica).update(
            hasta=date(2026, 2, 1)
        )

        self.assertExito(self.reportar(self.externo))

        self.assertEqual(self.alertas_de(self.tutor), [])

    def test_solo_el_tutor_academico_es_destinatario(self):
        self.assertExito(self.reportar(self.externo))

        for actor in (self.estudiante, self.coordinador, self.externo):
            with self.subTest(rol=actor.rol):
                self.assertEqual(self.alertas_de(actor), [])

    def test_la_alerta_atendida_deja_de_listarse_y_un_nuevo_reporte_crea_otra(self):
        self.assertExito(self.reportar(self.externo))
        Alerta.objects.update(atendida=True)
        self.assertEqual(self.alertas_de(self.tutor), [])

        self.assertExito(self.reportar(self.externo))

        self.assertEqual(len(self.alertas_de(self.tutor)), 1)
        self.assertEqual(Alerta.objects.count(), 2)
