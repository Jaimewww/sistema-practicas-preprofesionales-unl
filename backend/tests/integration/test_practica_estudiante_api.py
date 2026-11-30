# pyright: reportMissingImports=false, reportAttributeAccessIssue=false
"""Tarjeta ampliada del estudiante en las lecturas de prácticas (C-02, RF-05).

``GET /api/v1/practicas/`` y ``GET /api/v1/practicas/{id}/`` conservan su
payload de seis campos para todos los clientes. El actor guardado con rol
``estudiante`` puede pedir explícitamente ``?vista=estudiante`` para recibir,
además, solo metadatos reales que las pantallas usan: el período con sus fechas,
la entidad, el tutor académico vigente (``hasta`` nulo), el tutor de entidad y
la fecha real de inicio cuando el servidor ya la registró.

La ampliación no inventa semana ni calendario, no agrega contadores de horas
—para eso está ``GET /api/v1/practicas/{id}/horas/``— y no cambia
autenticación, alcance de filas, 404 ni el número de consultas por fila.
"""

from collections.abc import Callable
from datetime import date
from typing import Any, Protocol

import yaml
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.carreras.models import Carrera
from apps.entidades.models import EntidadReceptora
from apps.practicas.models import AsignacionTutor, Periodo, Practica
from apps.usuarios.models import Usuario

LISTA = "/api/v1/practicas/"
DETALLE = "/api/v1/practicas/{}/"
CAMPOS_BASE = {
    "id",
    "estudiante_id",
    "tipo",
    "subtipo",
    "estado",
    "horas_requeridas",
}
CAMPOS_AMPLIADOS = CAMPOS_BASE | {
    "periodo",
    "entidad",
    "tutor_academico",
    "tutor_entidad",
    "fecha_inicio_real",
}


class RespuestaAPI(Protocol):
    """Lo que estas pruebas leen de la respuesta HTTP de la API."""

    status_code: int
    content: bytes

    def json(self) -> Any: ...


def crear_usuario(username, rol, carrera=None, nombre=None):
    return Usuario.objects.create_user(
        username=username,
        nombre=nombre or username.title(),
        email=f"{username}@example.com",
        rol=rol,
        carrera=carrera,
        password=None,
    )


class PracticaEstudianteFixturesMixin:
    """Dos estudiantes, dos períodos y los seis roles acotados por carrera."""

    assertEqual: Callable[..., None]

    @classmethod
    def setUpTestData(cls):
        cls.carrera = Carrera.objects.create(
            codigo="ING-SIS", nombre="Ingeniería de Sistemas"
        )
        cls.otra_carrera = Carrera.objects.create(codigo="DER-001", nombre="Derecho")
        cls.entidad = EntidadReceptora.objects.create(
            nombre="Junta Parroquial de San Lucas"
        )
        cls.periodo = Periodo.objects.create(
            nombre="2026-1",
            fecha_inicio=date(2026, 1, 1),
            fecha_fin=date(2026, 7, 31),
        )
        cls.periodo_anterior = Periodo.objects.create(
            nombre="2025-2",
            fecha_inicio=date(2025, 8, 1),
            fecha_fin=date(2025, 12, 31),
        )
        cls.estudiante = crear_usuario(
            "estudiante1", Usuario.Rol.ESTUDIANTE, nombre="Ana Estudiante"
        )
        cls.par = crear_usuario(
            "estudiante2", Usuario.Rol.ESTUDIANTE, nombre="Beto Estudiante"
        )
        cls.ajeno = crear_usuario(
            "estudiante3", Usuario.Rol.ESTUDIANTE, nombre="Carla Estudiante"
        )
        cls.tutor = crear_usuario(
            "academico1",
            Usuario.Rol.TUTOR_ACADEMICO,
            cls.carrera,
            nombre="Tutor Activo",
        )
        cls.tutor_cerrado = crear_usuario(
            "academico2",
            Usuario.Rol.TUTOR_ACADEMICO,
            cls.carrera,
            nombre="Tutor Cerrado",
        )
        cls.externo = crear_usuario(
            "externo1",
            Usuario.Rol.TUTOR_ENTIDAD,
            nombre="Tutor de Entidad",
        )
        cls.coordinador = crear_usuario(
            "coordinador1",
            Usuario.Rol.COORDINADOR,
            cls.carrera,
            nombre="Coordinador",
        )
        cls.practica = cls.crear_practica(
            cls.estudiante,
            entidad=cls.entidad,
            tutor_entidad=cls.externo,
        )
        cls.practica.fecha_inicio_real = date(2026, 2, 2)
        cls.practica.save(update_fields=["fecha_inicio_real"])
        AsignacionTutor.objects.create(
            practica=cls.practica,
            tutor_academico=cls.tutor_cerrado,
            desde=date(2025, 8, 1),
            hasta=date(2025, 12, 31),
        )
        AsignacionTutor.objects.create(
            practica=cls.practica,
            tutor_academico=cls.tutor,
            desde=date(2026, 1, 5),
        )
        cls.comunitaria = cls.crear_comunitaria(cls.estudiante)
        cls.par_practica = cls.crear_practica(cls.par)
        cls.ajena = cls.crear_practica(cls.ajeno, carrera=cls.otra_carrera)

    @classmethod
    def crear_practica(cls, estudiante, carrera=None, entidad=None, tutor_entidad=None):
        practica = Practica(
            estudiante=estudiante,
            carrera=carrera or cls.carrera,
            entidad=cls.entidad if entidad is None else entidad,
            periodo=cls.periodo,
            tipo=Practica.Tipo.LABORAL,
            subtipo=Practica.Subtipo.PRACTICA,
            tutor_entidad=tutor_entidad,
            horas_requeridas=240,
            estado=Practica.Estado.EN_CURSO,
        )
        practica.full_clean()
        practica.save()
        return practica

    @classmethod
    def crear_comunitaria(cls, estudiante):
        practica = Practica(
            estudiante=estudiante,
            carrera=cls.carrera,
            periodo=cls.periodo_anterior,
            tipo=Practica.Tipo.COMUNITARIA,
            proyecto_vinculacion="Vinculación con la comunidad",
            horas_requeridas=120,
            estado=Practica.Estado.ASIGNADA,
        )
        practica.full_clean()
        practica.save()
        return practica

    def cliente(self, usuario=None):
        cliente = APIClient()
        if usuario is not None:
            cliente.force_authenticate(user=usuario)
        return cliente

    def listar(self, usuario=None, vista=None):
        url = LISTA if vista is None else f"{LISTA}?vista={vista}"
        return self.cliente(usuario).get(url)

    def detalle(self, usuario=None, practica=None, vista=None):
        objetivo = self.practica if practica is None else practica
        url = DETALLE.format(objetivo.pk)
        if vista is not None:
            url = f"{url}?vista={vista}"
        return self.cliente(usuario).get(url)

    def data(self, respuesta):
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        cuerpo = respuesta.json()
        self.assertIs(cuerpo["success"], True)
        return cuerpo["data"]

    def por_id(self, filas):
        return {fila["id"]: fila for fila in filas}


class PracticaEstudianteAmpliadaTests(PracticaEstudianteFixturesMixin, TestCase):
    """La tarjeta ampliada trae solo los metadatos guardados que usan las pantallas."""

    def test_la_lista_del_dueno_agrega_periodo_entidad_tutores_y_fecha_real(self):
        filas = self.por_id(self.data(self.listar(self.estudiante, vista="estudiante")))

        self.assertEqual(
            filas[self.practica.pk],
            {
                "id": self.practica.pk,
                "estudiante_id": self.estudiante.pk,
                "tipo": "laboral",
                "subtipo": "practica",
                "estado": "en_curso",
                "horas_requeridas": 240,
                "periodo": {
                    "id": self.periodo.pk,
                    "nombre": "2026-1",
                    "fecha_inicio": "2026-01-01",
                    "fecha_fin": "2026-07-31",
                },
                "entidad": {"id": self.entidad.pk, "nombre": self.entidad.nombre},
                "tutor_academico": {
                    "id": self.tutor.pk,
                    "nombre": self.tutor.nombre,
                },
                "tutor_entidad": {
                    "id": self.externo.pk,
                    "nombre": self.externo.nombre,
                },
                "fecha_inicio_real": "2026-02-02",
            },
        )

    def test_la_tarjeta_ampliada_expone_exactamente_los_campos_declarados(self):
        fila = self.por_id(self.data(self.listar(self.estudiante, vista="estudiante")))[
            self.practica.pk
        ]

        self.assertEqual(set(fila), CAMPOS_AMPLIADOS)
        self.assertEqual(
            set(fila["periodo"]), {"id", "nombre", "fecha_inicio", "fecha_fin"}
        )
        self.assertEqual(set(fila["entidad"]), {"id", "nombre"})
        self.assertEqual(set(fila["tutor_academico"]), {"id", "nombre"})
        self.assertEqual(set(fila["tutor_entidad"]), {"id", "nombre"})

    def test_el_detalle_del_dueno_tambien_se_amplia(self):
        fila = self.data(self.detalle(self.estudiante, vista="estudiante"))

        self.assertEqual(set(fila), CAMPOS_AMPLIADOS)
        self.assertEqual(fila["id"], self.practica.pk)
        self.assertEqual(fila["periodo"]["id"], self.periodo.pk)
        self.assertEqual(fila["tutor_academico"]["id"], self.tutor.pk)

    def test_la_fecha_real_es_nula_mientras_el_servidor_no_la_registra(self):
        filas = self.por_id(self.data(self.listar(self.estudiante, vista="estudiante")))

        self.assertIsNone(filas[self.comunitaria.pk]["fecha_inicio_real"])

    def test_sin_entidad_ni_tutores_los_campos_son_nulos_y_el_periodo_es_real(self):
        fila = self.por_id(self.data(self.listar(self.estudiante, vista="estudiante")))[
            self.comunitaria.pk
        ]

        self.assertIsNone(fila["entidad"])
        self.assertIsNone(fila["tutor_academico"])
        self.assertIsNone(fila["tutor_entidad"])
        self.assertEqual(
            fila["periodo"],
            {
                "id": self.periodo_anterior.pk,
                "nombre": "2025-2",
                "fecha_inicio": "2025-08-01",
                "fecha_fin": "2025-12-31",
            },
        )

    def test_el_tutor_academico_es_el_vigente_y_no_el_cerrado(self):
        segundo = self.crear_practica(self.estudiante)
        AsignacionTutor.objects.create(
            practica=segundo,
            tutor_academico=self.tutor,
            desde=date(2026, 3, 1),
        )
        AsignacionTutor.objects.create(
            practica=segundo,
            tutor_academico=self.tutor_cerrado,
            desde=date(2025, 9, 1),
            hasta=date(2026, 2, 28),
        )

        fila = self.por_id(self.data(self.listar(self.estudiante, vista="estudiante")))[
            segundo.pk
        ]

        self.assertEqual(fila["tutor_academico"]["id"], self.tutor.pk)

    def test_una_practica_ampliada_ajena_responde_el_mismo_404(self):
        respuesta = self.detalle(self.estudiante, self.par_practica, vista="estudiante")

        self.assertEqual(respuesta.status_code, 404)


class ContratoBasePreservadoTests(PracticaEstudianteFixturesMixin, TestCase):
    """Sin opt-in, o desde otro rol, la tarjeta de seis campos no cambia."""

    def test_la_lista_sin_vista_conserva_los_seis_campos(self):
        filas = self.data(self.listar(self.estudiante))

        for fila in filas:
            self.assertEqual(set(fila), CAMPOS_BASE)
        self.assertEqual(
            self.por_id(filas)[self.practica.pk],
            {
                "id": self.practica.pk,
                "estudiante_id": self.estudiante.pk,
                "tipo": "laboral",
                "subtipo": "practica",
                "estado": "en_curso",
                "horas_requeridas": 240,
            },
        )

    def test_el_detalle_sin_vista_conserva_los_seis_campos(self):
        fila = self.data(self.detalle(self.estudiante))

        self.assertEqual(fila["id"], self.practica.pk)
        self.assertEqual(set(fila), CAMPOS_BASE)

    def test_otro_rol_con_vista_estudiante_sigue_recibiendo_la_tarjeta_base(self):
        filas = self.data(self.listar(self.tutor, vista="estudiante"))

        self.assertTrue(filas)
        for fila in filas:
            self.assertEqual(set(fila), CAMPOS_BASE)

    def test_un_valor_de_vista_desconocido_se_ignora(self):
        filas = self.data(self.listar(self.estudiante, vista="tutor"))

        for fila in filas:
            self.assertEqual(set(fila), CAMPOS_BASE)

    def test_sin_autenticacion_la_vista_estudiante_sigue_siendo_401(self):
        respuesta = self.listar(vista="estudiante")

        self.assertEqual(respuesta.status_code, 401)

    def test_la_practica_inexistente_con_vista_estudiante_sigue_siendo_404(self):
        respuesta = self.cliente(self.estudiante).get(
            DETALLE.format(999999) + "?vista=estudiante"
        )

        self.assertEqual(respuesta.status_code, 404)

    def test_la_vista_estudiante_no_escribe_nada(self):
        antes = (
            Practica.objects.count(),
            AsignacionTutor.objects.count(),
            Practica.objects.order_by("pk").values_list(
                "pk", "estado", "fecha_inicio_real", "tutor_entidad_id"
            ),
        )

        self.data(self.listar(self.estudiante, vista="estudiante"))
        self.data(self.detalle(self.estudiante, vista="estudiante"))

        despues = (
            Practica.objects.count(),
            AsignacionTutor.objects.count(),
            Practica.objects.order_by("pk").values_list(
                "pk", "estado", "fecha_inicio_real", "tutor_entidad_id"
            ),
        )
        self.assertEqual(antes[:-1], despues[:-1])
        self.assertEqual(list(antes[-1]), list(despues[-1]))


class ConsultasFijasTests(PracticaEstudianteFixturesMixin, TestCase):
    """La ampliación no agrega una consulta por fila a la lista."""

    def test_la_lista_ampliada_usa_las_mismas_consultas_con_una_o_varias_filas(self):
        cliente = self.cliente(self.estudiante)
        with CaptureQueriesContext(connection) as dos_filas:
            respuesta = cliente.get(f"{LISTA}?vista=estudiante")
        self.assertEqual(respuesta.status_code, 200)
        self.assertIn("periodo", respuesta.json()["data"][0])

        for _ in range(3):
            self.crear_practica(self.estudiante)

        with CaptureQueriesContext(connection) as cinco_filas:
            respuesta = cliente.get(f"{LISTA}?vista=estudiante")
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(len(respuesta.json()["data"]), 5)
        self.assertIn("periodo", respuesta.json()["data"][0])

        self.assertEqual(len(cinco_filas), len(dos_filas))


class EsquemaVistaEstudianteTests(PracticaEstudianteFixturesMixin, TestCase):
    """El OpenAPI documenta el opt-in sin cambiar las respuestas base."""

    @override_settings(DEBUG=True)
    def test_la_lista_y_el_detalle_documentan_el_parametro_vista(self):
        documento = yaml.safe_load(self.client.get("/api/v1/schema/").content)

        for ruta in (
            "/api/v1/practicas/",
            "/api/v1/practicas/{practica_id}/",
        ):
            with self.subTest(ruta=ruta):
                parametros = documento["paths"][ruta]["get"]["parameters"]
                vista = next(
                    parametro
                    for parametro in parametros
                    if parametro["name"] == "vista"
                )
                self.assertEqual(vista["in"], "query")
                self.assertFalse(vista.get("required", False))
                self.assertEqual(vista["schema"]["enum"], ["estudiante"])

    @override_settings(DEBUG=True)
    def test_las_respuestas_base_del_esquema_no_cambian(self):
        documento = yaml.safe_load(self.client.get("/api/v1/schema/").content)
        rutas = documento["paths"]

        self.assertEqual(
            rutas["/api/v1/practicas/"]["get"]["responses"]["200"]["content"][
                "application/json"
            ]["schema"],
            {"type": "array", "items": {"$ref": "#/components/schemas/PracticaCard"}},
        )
        self.assertEqual(
            rutas["/api/v1/practicas/{practica_id}/"]["get"]["responses"]["200"][
                "content"
            ]["application/json"]["schema"],
            {"$ref": "#/components/schemas/PracticaCard"},
        )
