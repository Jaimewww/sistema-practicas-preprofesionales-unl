"""Acciones públicas de suspensión, reanudación y cancelación (RF-13, S7-S9).

``POST /api/v1/practicas/{id}/suspension/``, ``/reanudacion/`` y
``/cancelacion/`` son adaptadores finos de ``cambiar_estado_practica``. Cada
acción fija su destino y exige el origen exacto sobre la fila bloqueada, así que
la reanudación no corre desde «asignada» ni «en revisión final» —aunque el
servicio interno admite ``asignada → en_curso``— y ninguna de las tres rutas
abre el cierre. El cliente no elige el estado: el cuerpo solo admite ``motivo``.

Solo el coordinador activo de la carrera de la práctica actúa; la práctica de
otra carrera y la inexistente responden el mismo 404. Suspender y cancelar
exigen un motivo no vacío; reanudar no lo exige. La respuesta 200 es el envelope
de #77 con ``id``, ``estado`` y ``estado_display``, un origen distinto del
exigido es 409 ``transicion_invalida`` y ningún rechazo escribe estado ni
historial.
"""

from collections.abc import Callable
from typing import Any, Protocol, cast

import yaml
from django.test import TestCase, override_settings

from apps.auditoria.models import MENSAJE_MOTIVO, HistorialEstado
from apps.practicas.models import Practica
from apps.practicas.services import (
    MENSAJE_COORDINADOR,
    MENSAJE_TRANSICION,
    cambiar_estado_practica,
)
from apps.usuarios.models import Usuario
from tests.integration.test_reportes_flujo import FlujoFixturesMixin, crear_usuario

SUSPENSION = "/api/v1/practicas/{}/suspension/"
REANUDACION = "/api/v1/practicas/{}/reanudacion/"
CANCELACION = "/api/v1/practicas/{}/cancelacion/"
RUTAS = {
    "suspension": (SUSPENSION, Practica.Estado.SUSPENDIDA),
    "reanudacion": (REANUDACION, Practica.Estado.EN_CURSO),
    "cancelacion": (CANCELACION, Practica.Estado.CANCELADA),
}
CAMPOS_RESPUESTA = {"id", "estado", "estado_display"}
CAMPOS_MUTABLES = {"estado", "motivo_suspension", "motivo_cancelacion"}
# Textos públicos de esta superficie: el cuerpo solo lleva «motivo».
MENSAJE_CUERPO = "El cuerpo debe ser un objeto JSON."
MENSAJE_CAMPO_NO_ADMITIDO = (
    "Campo no admitido: la transición solo envía «motivo»."
)
MOTIVO_VALIDO = "Motivo suficientemente descriptivo."
MOTIVO_SUSPENSION = "Suspensión previa registrada."
ESQUEMA_PETICION = "#/components/schemas/TransicionPractica"
ESQUEMA_RESPUESTA = "#/components/schemas/PracticaTransicionada"


class RespuestaAPI(Protocol):
    """Lo que estas pruebas leen de la respuesta HTTP de la API.

    El cliente de pruebas de DRF devuelve un ``HttpResponse`` al que Django le
    agrega ``.json()`` en tiempo de ejecución; ni Django ni DRF declaran ese
    método, así que el contrato que usa la prueba se declara acá.
    """

    status_code: int
    content: bytes

    def json(self) -> Any: ...


class TransicionesFixturesMixin(FlujoFixturesMixin):
    """Dos carreras con seis roles y prácticas en cada estado de origen."""

    carrera: Any
    practica: Practica
    suspendida: Practica
    suspendida_ajena: Practica
    asignada: Practica
    en_revision_final: Practica
    ajena: Practica
    cerrada: Practica
    cancelada: Practica
    estudiante: Usuario
    par: Usuario
    tutor: Usuario
    externo: Usuario
    coordinador: Usuario
    coordinador_par: Usuario
    director: Usuario
    secretaria: Usuario

    assertEqual: Callable[..., None]
    assertIn: Callable[..., None]

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.director = crear_usuario("director1", Usuario.Rol.DIRECTOR, cls.carrera)
        cls.secretaria = crear_usuario(
            "secretaria1", Usuario.Rol.SECRETARIA, cls.carrera
        )
        cls.asignada = cls.crear(cls.par)
        cls.en_revision_final = cls.crear(
            cls.par, estado=Practica.Estado.EN_REVISION_FINAL
        )
        cls.suspendida = cls.crear(cls.par, estado=Practica.Estado.EN_CURSO)
        cambiar_estado_practica(
            practica=cls.suspendida,
            nuevo_estado=Practica.Estado.SUSPENDIDA,
            autor=cls.coordinador,
            motivo=MOTIVO_SUSPENSION,
        )
        cls.suspendida.refresh_from_db()
        cls.suspendida_ajena = cls.crear(
            cls.par, carrera=cls.otra_carrera, estado=Practica.Estado.EN_CURSO
        )
        cambiar_estado_practica(
            practica=cls.suspendida_ajena,
            nuevo_estado=Practica.Estado.SUSPENDIDA,
            autor=cls.coordinador_par,
            motivo=MOTIVO_SUSPENSION,
        )
        cls.suspendida_ajena.refresh_from_db()

    def practica_valida(self, accion):
        """Práctica en el estado de origen que la acción exige."""
        if accion == "suspension":
            return self.practica
        return self.suspendida

    def publicar(
        self, usuario, accion, practica=None, cuerpo=None, crudo=None
    ) -> RespuestaAPI:
        """``POST`` de la acción; ``crudo`` envía el texto tal cual como cuerpo."""
        ruta = RUTAS[accion][0]
        objetivo = self.practica if practica is None else practica
        pk = objetivo.pk if isinstance(objetivo, Practica) else objetivo
        cliente = self.cliente(usuario)
        if crudo is not None:
            respuesta = cliente.post(
                ruta.format(pk), data=crudo, content_type="application/json"
            )
        else:
            datos = {} if cuerpo is None else cuerpo
            respuesta = cliente.post(ruta.format(pk), datos, format="json")
        # El cliente de pruebas de DRF no declara el tipo de su respuesta.
        return cast(RespuestaAPI, respuesta)

    def instantanea(self):
        """Filas de práctica, historial y conteos: un rechazo no cambia nada."""
        return (
            super().fotografia(),
            tuple(Practica.objects.order_by("pk").values()),
            tuple(
                HistorialEstado.objects.order_by("pk").values_list(
                    "pk",
                    "practica_id",
                    "estado_anterior",
                    "estado_nuevo",
                    "motivo",
                    "autor_id",
                )
            ),
        )

    def assertExito(self, respuesta, practica, destino):
        self.assertEqual(respuesta.status_code, 200)
        cuerpo = respuesta.json()
        self.assertEqual(
            cuerpo,
            {
                "success": True,
                "message": "Operación exitosa.",
                "data": {
                    "id": practica.pk,
                    "estado": destino,
                    "estado_display": Practica.Estado(destino).label,
                },
                "errors": None,
                "meta": {},
            },
        )
        return cuerpo["data"]

    def assertRechazo(self, respuesta, estado, mensaje, errores):
        self.assertEqual(respuesta.status_code, estado)
        self.assertEqual(
            respuesta.json(),
            {
                "success": False,
                "message": mensaje,
                "data": None,
                "errors": errores,
                "meta": {},
            },
        )

    def assertSinEscrituras(self, antes):
        self.assertEqual(self.instantanea(), antes)

    def assertEfectos(
        self, antes, practica, origen, destino, motivo, autor, campo_motivo=None
    ):
        """Una transición válida toca el estado, su motivo y una fila de diario."""
        conteos_antes, practicas_antes, historial_antes = antes
        conteos_despues, practicas_despues, historial_despues = self.instantanea()
        self.assertEqual(
            conteos_despues,
            {
                **conteos_antes,
                "HistorialEstado": conteos_antes["HistorialEstado"] + 1,
            },
        )
        previa = next(
            fila for fila in practicas_antes if fila["id"] == practica.pk
        )
        guardada = next(
            fila for fila in practicas_despues if fila["id"] == practica.pk
        )
        self.assertEqual(
            {
                clave: valor
                for clave, valor in guardada.items()
                if clave not in CAMPOS_MUTABLES
            },
            {
                clave: valor
                for clave, valor in previa.items()
                if clave not in CAMPOS_MUTABLES
            },
        )
        self.assertEqual(guardada["estado"], destino)
        if campo_motivo is None:
            for campo in ("motivo_suspension", "motivo_cancelacion"):
                self.assertEqual(guardada[campo], previa[campo])
        else:
            self.assertEqual(guardada[campo_motivo], motivo)
        self.assertEqual(
            [fila for fila in practicas_despues if fila["id"] != practica.pk],
            [fila for fila in practicas_antes if fila["id"] != practica.pk],
        )
        self.assertEqual(
            historial_despues[: len(historial_antes)], historial_antes
        )
        self.assertEqual(len(historial_despues), len(historial_antes) + 1)
        self.assertEqual(
            historial_despues[-1][1:],
            (practica.pk, origen, destino, motivo, autor.pk),
        )

    def assertOrigenInvalido(self, accion, practica):
        """Un origen distinto del exigido es 409 y no deja ninguna escritura."""
        destino = RUTAS[accion][1]
        antes = self.instantanea()
        respuesta = self.publicar(
            self.coordinador,
            accion,
            practica,
            cuerpo={"motivo": MOTIVO_VALIDO},
        )
        self.assertRechazo(
            respuesta,
            409,
            "Solicitud inválida.",
            {
                "detail": MENSAJE_TRANSICION.format(
                    origen=practica.estado, destino=destino
                ),
                "code": "transicion_invalida",
            },
        )
        self.assertSinEscrituras(antes)


class TransicionesExitoTests(TransicionesFixturesMixin, TestCase):
    """Cada acción válida cambia el estado y agrega una fila con su autor."""

    def test_suspender_guarda_estado_motivo_e_historial_del_coordinador(self):
        antes = self.instantanea()

        respuesta = self.publicar(
            self.coordinador,
            "suspension",
            cuerpo={"motivo": "  Cambio de entidad.  "},
        )

        self.assertExito(respuesta, self.practica, Practica.Estado.SUSPENDIDA)
        self.assertEfectos(
            antes,
            self.practica,
            Practica.Estado.EN_CURSO,
            Practica.Estado.SUSPENDIDA,
            "Cambio de entidad.",
            self.coordinador,
            campo_motivo="motivo_suspension",
        )

    def test_reanudar_no_exige_motivo(self):
        antes = self.instantanea()

        respuesta = self.publicar(
            self.coordinador, "reanudacion", self.suspendida, cuerpo={}
        )

        self.assertExito(respuesta, self.suspendida, Practica.Estado.EN_CURSO)
        self.assertEfectos(
            antes,
            self.suspendida,
            Practica.Estado.SUSPENDIDA,
            Practica.Estado.EN_CURSO,
            "",
            self.coordinador,
        )

    def test_reanudar_conserva_su_motivo_recortado(self):
        antes = self.instantanea()

        respuesta = self.publicar(
            self.coordinador,
            "reanudacion",
            self.suspendida,
            cuerpo={"motivo": "  Retomamos el cronograma.  "},
        )

        self.assertExito(respuesta, self.suspendida, Practica.Estado.EN_CURSO)
        self.assertEfectos(
            antes,
            self.suspendida,
            Practica.Estado.SUSPENDIDA,
            Practica.Estado.EN_CURSO,
            "Retomamos el cronograma.",
            self.coordinador,
        )

    def test_cancelar_registra_su_motivo_y_conserva_el_de_suspension(self):
        antes = self.instantanea()

        respuesta = self.publicar(
            self.coordinador,
            "cancelacion",
            self.suspendida,
            cuerpo={"motivo": "  Abandono de la práctica.  "},
        )

        self.assertExito(respuesta, self.suspendida, Practica.Estado.CANCELADA)
        self.assertEfectos(
            antes,
            self.suspendida,
            Practica.Estado.SUSPENDIDA,
            Practica.Estado.CANCELADA,
            "Abandono de la práctica.",
            self.coordinador,
            campo_motivo="motivo_cancelacion",
        )
        self.assertEqual(
            Practica.objects.get(pk=self.suspendida.pk).motivo_suspension,
            MOTIVO_SUSPENSION,
        )


class TransicionesMotivoTests(TransicionesFixturesMixin, TestCase):
    """Suspender y cancelar exigen un motivo no vacío; nada se escribe."""

    def test_suspender_y_cancelar_exigen_motivo_no_vacio(self):
        for accion in ("suspension", "cancelacion"):
            for cuerpo in ({}, {"motivo": ""}, {"motivo": " \t\n "}):
                with self.subTest(accion=accion, cuerpo=cuerpo):
                    antes = self.instantanea()
                    self.assertRechazo(
                        self.publicar(
                            self.coordinador,
                            accion,
                            self.practica_valida(accion),
                            cuerpo=cuerpo,
                        ),
                        400,
                        "Datos inválidos.",
                        {"motivo": [MENSAJE_MOTIVO]},
                    )
                    self.assertSinEscrituras(antes)


class TransicionesCuerpoTests(TransicionesFixturesMixin, TestCase):
    """El cuerpo es estricto: solo «motivo», y nunca el estado destino."""

    def test_un_cuerpo_que_no_es_objeto_responde_400_sin_escribir(self):
        for accion in RUTAS:
            for cuerpo in ([{"motivo": MOTIVO_VALIDO}], ["motivo"], "motivo", 7):
                with self.subTest(accion=accion, cuerpo=cuerpo):
                    antes = self.instantanea()
                    self.assertRechazo(
                        self.publicar(
                            self.coordinador,
                            accion,
                            self.practica_valida(accion),
                            cuerpo=cuerpo,
                        ),
                        400,
                        "Datos inválidos.",
                        {"non_field_errors": [MENSAJE_CUERPO]},
                    )
                    self.assertSinEscrituras(antes)

    def test_el_cliente_no_puede_fijar_el_estado_ni_otras_claves(self):
        campos = (
            "estado",
            "nuevo_estado",
            "motivo_cancelacion",
            "practica",
            "autor",
            "id",
        )
        for accion in RUTAS:
            for campo in campos:
                with self.subTest(accion=accion, campo=campo):
                    antes = self.instantanea()
                    self.assertRechazo(
                        self.publicar(
                            self.coordinador,
                            accion,
                            self.practica_valida(accion),
                            cuerpo={"motivo": MOTIVO_VALIDO, campo: "cerrada"},
                        ),
                        400,
                        "Datos inválidos.",
                        {campo: [MENSAJE_CAMPO_NO_ADMITIDO]},
                    )
                    self.assertSinEscrituras(antes)

    def test_un_motivo_que_no_es_texto_responde_400_sin_escribir(self):
        antes = self.instantanea()
        for valor in (5, ["motivo"], {"motivo": 1}, None):
            with self.subTest(valor=valor):
                respuesta = self.publicar(
                    self.coordinador, "suspension", cuerpo={"motivo": valor}
                )
                self.assertEqual(respuesta.status_code, 400)
                cuerpo = respuesta.json()
                self.assertEqual(cuerpo["message"], "Datos inválidos.")
                self.assertEqual(list(cuerpo["errors"]), ["motivo"])
        self.assertSinEscrituras(antes)

    def test_un_cuerpo_que_no_es_json_responde_400_sin_escribir(self):
        antes = self.instantanea()

        respuesta = self.publicar(
            self.coordinador, "suspension", crudo="{no es json"
        )

        self.assertEqual(respuesta.status_code, 400)
        cuerpo = respuesta.json()
        self.assertEqual(cuerpo["message"], "Solicitud inválida.")
        self.assertEqual(cuerpo["errors"]["code"], "parse_error")
        self.assertSinEscrituras(antes)


class TransicionesOrigenTests(TransicionesFixturesMixin, TestCase):
    """Cada acción exige su origen exacto, no cualquier arista del servicio."""

    def test_la_suspension_solo_corre_desde_en_curso(self):
        practicas = (
            self.asignada,
            self.en_revision_final,
            self.suspendida,
            self.cerrada,
            self.cancelada,
        )
        for practica in practicas:
            with self.subTest(practica=practica.pk, estado=practica.estado):
                self.assertOrigenInvalido("suspension", practica)

    def test_la_reanudacion_exige_origen_suspendida(self):
        """``asignada → en_curso`` es legal en el servicio, no por esta ruta."""
        practicas = (
            self.asignada,
            self.en_revision_final,
            self.practica,
            self.cerrada,
            self.cancelada,
        )
        for practica in practicas:
            with self.subTest(practica=practica.pk, estado=practica.estado):
                self.assertOrigenInvalido("reanudacion", practica)

    def test_la_cancelacion_exige_origen_suspendida(self):
        practicas = (
            self.asignada,
            self.practica,
            self.en_revision_final,
            self.cerrada,
            self.cancelada,
        )
        for practica in practicas:
            with self.subTest(practica=practica.pk, estado=practica.estado):
                self.assertOrigenInvalido("cancelacion", practica)


class TransicionesAlcanceTests(TransicionesFixturesMixin, TestCase):
    """Rol y carrera antes del cuerpo: 401/403/404 sin filtrar ni escribir."""

    def test_la_practica_fuera_de_carrera_y_la_inexistente_dan_el_mismo_404(self):
        antes = self.instantanea()
        for accion in RUTAS:
            referencia = self.publicar(
                self.coordinador, accion, 999_999, cuerpo={"motivo": MOTIVO_VALIDO}
            )
            self.assertRechazo(
                referencia,
                404,
                "Recurso no encontrado.",
                {"detail": "No encontrado.", "code": "no_encontrado"},
            )
            for practica in (self.ajena, self.suspendida_ajena):
                with self.subTest(accion=accion, practica=practica.pk):
                    respuesta = self.publicar(
                        self.coordinador,
                        accion,
                        practica,
                        cuerpo={"motivo": MOTIVO_VALIDO},
                    )
                    self.assertEqual(respuesta.json(), referencia.json())
                    self.assertRechazo(
                        respuesta,
                        404,
                        "Recurso no encontrado.",
                        {"detail": "No encontrado.", "code": "no_encontrado"},
                    )
        self.assertSinEscrituras(antes)

    def test_el_404_no_depende_del_cuerpo(self):
        antes = self.instantanea()
        for accion in RUTAS:
            referencia = self.publicar(self.coordinador, accion, 999_999, cuerpo={})
            for cuerpo in ({}, {"estado": "cerrada"}, [1], "texto"):
                with self.subTest(accion=accion, cuerpo=cuerpo):
                    respuesta = self.publicar(
                        self.coordinador, accion, self.ajena, cuerpo=cuerpo
                    )
                    self.assertEqual(respuesta.status_code, 404)
                    self.assertEqual(respuesta.json(), referencia.json())
        self.assertSinEscrituras(antes)

    def test_anonimo_y_cuenta_sin_fila_vigente_reciben_401(self):
        inactivo = crear_usuario("inactivo1", Usuario.Rol.COORDINADOR, self.carrera)
        Usuario.objects.filter(pk=inactivo.pk).update(is_active=False)
        antes = self.instantanea()
        for accion in RUTAS:
            actores = (None, inactivo, Usuario(username="fantasma"))
            for actor in actores:
                with self.subTest(
                    accion=accion,
                    actor=getattr(actor, "username", "anonimo"),
                ):
                    self.assertRechazo(
                        self.publicar(
                            actor,
                            accion,
                            self.practica_valida(accion),
                            cuerpo={"motivo": MOTIVO_VALIDO},
                        ),
                        401,
                        "Autenticación requerida.",
                        {
                            "detail": "Se requiere autenticación.",
                            "code": "no_autenticado",
                        },
                    )
        self.assertSinEscrituras(antes)

    def test_los_demas_roles_reciben_403_sin_escribir(self):
        actores = {
            "estudiante": self.estudiante,
            "tutor_academico": self.tutor,
            "tutor_entidad": self.externo,
            "director": self.director,
            "secretaria": self.secretaria,
        }
        antes = self.instantanea()
        for accion in RUTAS:
            for rol, actor in actores.items():
                with self.subTest(accion=accion, rol=rol):
                    self.assertRechazo(
                        self.publicar(
                            actor,
                            accion,
                            self.practica,
                            cuerpo={"motivo": MOTIVO_VALIDO},
                        ),
                        403,
                        "Permiso denegado.",
                        {
                            "detail": MENSAJE_COORDINADOR,
                            "code": "permiso_denegado",
                        },
                    )
        self.assertSinEscrituras(antes)

    def test_el_rol_se_comprueba_antes_que_la_existencia_y_el_cuerpo(self):
        for accion in RUTAS:
            with self.subTest(accion=accion):
                respuesta = self.publicar(
                    self.estudiante, accion, 999_999, cuerpo={"estado": "cerrada"}
                )
                self.assertEqual(respuesta.status_code, 403)
                self.assertEqual(
                    respuesta.json()["errors"]["code"], "permiso_denegado"
                )


class TransicionesMetodoTests(TransicionesFixturesMixin, TestCase):
    """Las tres rutas de acción solo aceptan ``POST``."""

    def test_cada_ruta_solo_responde_a_post(self):
        antes = self.instantanea()
        for accion, (ruta, _) in RUTAS.items():
            practica = self.practica_valida(accion)
            cliente = self.cliente(self.coordinador)
            for metodo in ("get", "put", "delete"):
                with self.subTest(accion=accion, metodo=metodo):
                    if metodo == "get":
                        respuesta = cliente.get(ruta.format(practica.pk))
                    elif metodo == "put":
                        respuesta = cliente.put(
                            ruta.format(practica.pk), {}, format="json"
                        )
                    else:
                        respuesta = cliente.delete(ruta.format(practica.pk))
                    self.assertEqual(respuesta.status_code, 405)
                    cuerpo = respuesta.json()
                    self.assertEqual(cuerpo["message"], "Solicitud inválida.")
                    self.assertEqual(
                        cuerpo["errors"]["code"], "method_not_allowed"
                    )
        self.assertSinEscrituras(antes)


class TransicionesSchemaTests(TransicionesFixturesMixin, TestCase):
    """El contrato OpenAPI publica las tres rutas POST, su DTO y sus errores."""

    @override_settings(DEBUG=True)
    def test_las_tres_rutas_publican_solo_post_y_su_contrato(self):
        documento = yaml.safe_load(self.client.get("/api/v1/schema/").content)
        for accion, (ruta, _) in RUTAS.items():
            ruta_schema = ruta.format("{practica_id}")
            with self.subTest(accion=accion):
                self.assertIn(ruta_schema, documento["paths"])
                self.assertEqual(set(documento["paths"][ruta_schema]), {"post"})
                operacion = documento["paths"][ruta_schema]["post"]
                self.assertLessEqual(
                    {"200", "400", "401", "403", "404", "409"},
                    set(operacion["responses"]),
                )
                self.assertEqual(operacion["security"], [{"jwtAuth": []}])
                self.assertIn("practicas", operacion["tags"])
                peticion = operacion["requestBody"]["content"][
                    "application/json"
                ]["schema"]
                self.assertEqual(peticion["$ref"], ESQUEMA_PETICION)
                respuesta = operacion["responses"]["200"]["content"][
                    "application/json"
                ]["schema"]
                self.assertEqual(respuesta["$ref"], ESQUEMA_RESPUESTA)

        componentes = documento["components"]["schemas"]
        self.assertEqual(
            set(componentes["TransicionPractica"]["properties"]), {"motivo"}
        )
        self.assertEqual(
            set(componentes["PracticaTransicionada"]["properties"]),
            CAMPOS_RESPUESTA,
        )
