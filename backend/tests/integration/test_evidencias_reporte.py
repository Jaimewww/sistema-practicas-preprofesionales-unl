"""Reporte semanal con actividades y evidencias PDF versionadas (C-03, #157).

S2: el alta JSON y sus respuestas legadas no cambian; el alta ``multipart/form-data``
suma ``actividades`` y ``evidencias`` (uno o más PDF). S3: cada PDF tiene hasta
5 MB y el reenvío opcional con PDFs nuevos conserva la versión anterior y la
observación del tutor; un rechazo no deja filas ni archivos parciales. S4: la
descarga es una ruta autenticada con el alcance de filas de la práctica y
ninguna respuesta publica una URL de archivo.

Cada prueba usa su propio ``MEDIA_ROOT`` temporal (D10), así que «no quedó
ningún archivo» se comprueba contra un directorio vacío y no contra lo que dejó
otra prueba.
"""

import os
import shutil
import tempfile
from collections.abc import Callable
from datetime import date
from unittest import mock

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import SimpleTestCase, TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from drf_spectacular.generators import SchemaGenerator
from rest_framework.test import APIClient

from apps.actividades.models import (
    MAX_INFORME_BYTES,
    MENSAJE_ARCHIVO_PDF,
    MENSAJE_ARCHIVO_TAMANO,
    Validacion,
)
from apps.carreras.models import Carrera
from apps.entidades.models import EntidadReceptora
from apps.practicas.models import AsignacionTutor, Periodo, Practica
from apps.reportes.models import EvidenciaReporte, ReporteSemanal
from apps.reportes.serializers import (
    MENSAJE_ACTIVIDADES,
    MENSAJE_CAMPO_NO_ADMITIDO,
    MENSAJE_SIN_EVIDENCIAS,
)
from apps.usuarios.models import Usuario

REPORTES = "/api/v1/practicas/{}/reportes/"
DEVOLVER = "/api/v1/reportes/{}/devolver/"
VALIDAR = "/api/v1/reportes/{}/validar/"
REENVIAR = "/api/v1/reportes/{}/reenviar/"
DETALLE = "/api/v1/reportes/{}/"
DESCARGA = "/api/v1/reportes/{}/evidencias/{}/"
OBSERVACION = "Adjunte la minuta de la reunión."
ACTIVIDADES = "Levanté requisitos con la entidad.\nPrototipé el formulario."
PDF = b"%PDF-1.4\n% evidencia de la semana\n"
NO_PDF = b"GIF89a" + b"0" * 32
CAMPOS_ALTA = {
    "id",
    "practica_id",
    "semana",
    "horas_reportadas",
    "estado",
    "requiere_revision",
    "fecha_registro",
}
CAMPOS_TARJETA = {"id", "practica_id", "semana", "horas_reportadas", "estado"}
CAMPOS_DETALLE = {
    "id",
    "semana",
    "horas_reportadas",
    "estado",
    "fecha_registro",
    "devolucion",
    "actividades",
    "version",
    "evidencias",
    "devoluciones",
}
CAMPOS_EVIDENCIA = {
    "id",
    "version",
    "autor_id",
    "estado_revision",
    "nombre",
    "tamano_bytes",
    "subida_en",
    "descarga",
}
# T9: consultas de la lista y del detalle, constantes en el número de reportes,
# evidencias y devoluciones (actor, alcance, reportes y las dos precargas).
CONSULTAS_LISTA = 8
CONSULTAS_DETALLE = 8


def pdf(nombre="semana-1.pdf", contenido=PDF):
    return SimpleUploadedFile(nombre, contenido, content_type="application/pdf")


def pdf_de(tamano, nombre="grande.pdf"):
    """PDF con firma válida y exactamente ``tamano`` bytes."""
    return pdf(nombre, b"%PDF-" + b"0" * (tamano - 5))


def crear_usuario(username, rol, carrera=None):
    return Usuario.objects.create_user(
        username=username,
        nombre=username.title(),
        email=f"{username}@example.com",
        rol=rol,
        carrera=carrera,
        password=None,
    )


class EvidenciasFixturesMixin:
    """Práctica en curso del estudiante con su tutor, otra de un par y el coordinador."""

    assertEqual: Callable[..., None]
    assertFalse: Callable[..., None]
    assertIs: Callable[..., None]
    assertIsNone: Callable[..., None]
    assertTrue: Callable[..., None]
    addCleanup: Callable[..., None]

    @classmethod
    def setUpTestData(cls):
        cls.carrera = Carrera.objects.create(
            codigo="ING-SIS", nombre="Ingeniería de Sistemas"
        )
        cls.entidad = EntidadReceptora.objects.create(
            nombre="Junta Parroquial de San Lucas"
        )
        cls.periodo = Periodo.objects.create(
            nombre="2026-1", fecha_inicio=date(2026, 1, 1), fecha_fin=date(2026, 7, 31)
        )
        cls.estudiante = crear_usuario("estudiante1", Usuario.Rol.ESTUDIANTE)
        cls.par = crear_usuario("estudiante2", Usuario.Rol.ESTUDIANTE)
        cls.tutor = crear_usuario(
            "academico1", Usuario.Rol.TUTOR_ACADEMICO, cls.carrera
        )
        cls.coordinador = crear_usuario(
            "coordinador1", Usuario.Rol.COORDINADOR, cls.carrera
        )
        cls.practica = cls.crear_practica(cls.estudiante)
        cls.ajena = cls.crear_practica(cls.par)
        for practica in (cls.practica, cls.ajena):
            AsignacionTutor.objects.create(
                practica=practica, tutor_academico=cls.tutor, desde=date(2026, 1, 1)
            )

    @classmethod
    def crear_practica(cls, estudiante):
        practica = Practica(
            estudiante=estudiante,
            carrera=cls.carrera,
            entidad=cls.entidad,
            periodo=cls.periodo,
            tipo=Practica.Tipo.LABORAL,
            subtipo=Practica.Subtipo.PRACTICA,
            horas_requeridas=240,
            estado=Practica.Estado.EN_CURSO,
        )
        practica.full_clean()
        practica.save()
        return practica

    def setUp(self):
        """``MEDIA_ROOT`` vacío por prueba; se borra al terminar (D10)."""
        media = tempfile.mkdtemp(prefix="c03-evidencias-")
        ajuste = override_settings(MEDIA_ROOT=media)
        ajuste.enable()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        self.addCleanup(ajuste.disable)

    def cliente(self, usuario=None):
        cliente = APIClient()
        if usuario is not None:
            cliente.force_authenticate(user=usuario)
        return cliente

    def archivos_en_media(self):
        """Rutas relativas de todo archivo guardado bajo el ``MEDIA_ROOT`` temporal."""
        raiz = settings.MEDIA_ROOT
        return sorted(
            os.path.relpath(os.path.join(carpeta, nombre), raiz)
            for carpeta, _, nombres in os.walk(raiz)
            for nombre in nombres
        )

    def alta_multipart(self, datos=None, usuario=None, practica=None):
        cuerpo = {
            "semana": 1,
            "horas_reportadas": 8,
            "actividades": ACTIVIDADES,
            "evidencias": [pdf()],
        }
        cuerpo.update(datos or {})
        cuerpo = {clave: valor for clave, valor in cuerpo.items() if valor is not None}
        return self.cliente(usuario or self.estudiante).post(
            REPORTES.format((practica or self.practica).pk), cuerpo, format="multipart"
        )

    def assertRechazo400(self, respuesta, errores):
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(
            respuesta.json(),
            {
                "success": False,
                "message": "Datos inválidos.",
                "data": None,
                "errors": errores,
                "meta": {},
            },
        )

    def assertSinEscrituras(self):
        """Ni filas de reporte o evidencia ni archivos bajo ``MEDIA_ROOT``."""
        self.assertEqual(ReporteSemanal.objects.count(), 0)
        self.assertEqual(EvidenciaReporte.objects.count(), 0)
        self.assertEqual(self.archivos_en_media(), [])


class AltaMultipartTests(EvidenciasFixturesMixin, TestCase):
    """S2/S3: alta con actividades y PDFs; todo rechazo es atómico (D4)."""

    def test_el_alta_multipart_guarda_actividades_y_evidencias_privadas(self):
        respuesta = self.alta_multipart(
            {"evidencias": [pdf("uno.pdf"), pdf("dos.pdf", PDF + b"2")]}
        )

        self.assertEqual(respuesta.status_code, 201)
        cuerpo = respuesta.json()
        self.assertIs(cuerpo["success"], True)
        # La respuesta del alta es la legada: sin rutas de archivo ni campos nuevos.
        self.assertEqual(set(cuerpo["data"]), CAMPOS_ALTA)
        self.assertEqual(cuerpo["data"]["estado"], ReporteSemanal.Estado.EN_REVISION)
        reporte = ReporteSemanal.objects.get(practica=self.practica)
        self.assertEqual(reporte.actividades, ACTIVIDADES)
        evidencias = list(reporte.evidencias.order_by("pk"))
        self.assertEqual(
            [(e.version, e.nombre, e.tamano_bytes) for e in evidencias],
            [(1, "uno.pdf", len(PDF)), (1, "dos.pdf", len(PDF) + 1)],
        )
        prefijo = f"reportes_evidencias/practica-{self.practica.pk}/"
        for evidencia, contenido in zip(evidencias, (PDF, PDF + b"2"), strict=True):
            self.assertTrue(evidencia.archivo.name.startswith(prefijo))
            with evidencia.archivo.open("rb") as archivo:
                self.assertEqual(archivo.read(), contenido)
        self.assertEqual(len(self.archivos_en_media()), 2)

    def test_un_pdf_de_exactamente_5_mb_se_acepta(self):
        respuesta = self.alta_multipart({"evidencias": [pdf_de(MAX_INFORME_BYTES)]})

        self.assertEqual(respuesta.status_code, 201)
        evidencia = EvidenciaReporte.objects.get()
        self.assertEqual(evidencia.tamano_bytes, 5 * 1024 * 1024)
        self.assertEqual(len(self.archivos_en_media()), 1)

    def test_un_pdf_de_5_mb_mas_un_byte_se_rechaza_sin_escribir(self):
        respuesta = self.alta_multipart(
            {"evidencias": [pdf_de(MAX_INFORME_BYTES + 1, "pesado.pdf")]}
        )

        self.assertRechazo400(
            respuesta,
            {"evidencias": [MENSAJE_ARCHIVO_TAMANO.format(nombre="pesado.pdf")]},
        )
        self.assertSinEscrituras()

    def test_un_archivo_que_no_es_pdf_se_rechaza_por_extension_o_firma(self):
        for archivo in (
            pdf("notas.txt", PDF),  # firma válida, extensión ajena
            pdf("falso.pdf", NO_PDF),  # extensión válida, firma ajena
        ):
            with self.subTest(nombre=archivo.name):
                respuesta = self.alta_multipart({"evidencias": [archivo]})
                self.assertRechazo400(
                    respuesta,
                    {"evidencias": [MENSAJE_ARCHIVO_PDF.format(nombre=archivo.name)]},
                )
                self.assertSinEscrituras()

    def test_un_pdf_invalido_junto_a_uno_valido_no_guarda_ninguno(self):
        respuesta = self.alta_multipart(
            {"evidencias": [pdf("bueno.pdf"), pdf("falso.pdf", NO_PDF)]}
        )

        self.assertRechazo400(
            respuesta,
            {"evidencias": [MENSAJE_ARCHIVO_PDF.format(nombre="falso.pdf")]},
        )
        self.assertSinEscrituras()

    def test_sin_evidencias_el_alta_multipart_se_rechaza(self):
        respuesta = self.alta_multipart({"evidencias": None})

        self.assertRechazo400(respuesta, {"evidencias": [MENSAJE_SIN_EVIDENCIAS]})
        self.assertSinEscrituras()

    def test_sin_actividades_o_en_blanco_el_alta_multipart_se_rechaza(self):
        for actividades in (None, "", "   "):
            with self.subTest(actividades=actividades):
                respuesta = self.alta_multipart({"actividades": actividades})
                self.assertRechazo400(
                    respuesta, {"actividades": [MENSAJE_ACTIVIDADES]}
                )
                self.assertSinEscrituras()

    def test_la_semana_duplicada_multipart_es_409_sin_archivos(self):
        ReporteSemanal.objects.create(
            practica=self.practica, semana=1, horas_reportadas=8
        )

        respuesta = self.alta_multipart()

        self.assertEqual(respuesta.status_code, 409)
        self.assertEqual(respuesta.json()["errors"]["code"], "semana_duplicada")
        self.assertEqual(ReporteSemanal.objects.count(), 1)
        self.assertEqual(EvidenciaReporte.objects.count(), 0)
        self.assertEqual(self.archivos_en_media(), [])

    def test_un_fallo_al_guardar_el_segundo_pdf_borra_el_primero(self):
        """D4: si una escritura posterior falla, el PDF ya guardado se elimina."""
        guardar = FileSystemStorage._save
        llamadas = []

        def falla_en_el_segundo(storage, nombre, contenido):
            llamadas.append(nombre)
            if len(llamadas) == 2:
                raise OSError("disco lleno")
            return guardar(storage, nombre, contenido)

        with (
            mock.patch.object(
                FileSystemStorage,
                "_save",
                autospec=True,
                side_effect=falla_en_el_segundo,
            ),
            self.assertLogs("apps.contrato.exceptions", "ERROR"),
        ):
            respuesta = self.alta_multipart(
                {"evidencias": [pdf("uno.pdf"), pdf("dos.pdf")]}
            )

        self.assertEqual(respuesta.status_code, 500)
        self.assertEqual(respuesta.json()["errors"]["code"], "error_interno")
        self.assertEqual(len(llamadas), 2)
        self.assertSinEscrituras()

    def test_un_pdf_escrito_a_medias_se_borra(self):
        """S3: un fallo a mitad de la escritura no deja el archivo parcial."""

        def escribe_a_medias(storage, nombre, contenido):
            ruta = storage.path(nombre)
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, "wb") as parcial:
                parcial.write(PDF[:5])
            raise OSError("disco lleno")

        with (
            mock.patch.object(
                FileSystemStorage,
                "_save",
                autospec=True,
                side_effect=escribe_a_medias,
            ),
            self.assertLogs("apps.contrato.exceptions", "ERROR"),
        ):
            respuesta = self.alta_multipart()

        self.assertEqual(respuesta.status_code, 500)
        self.assertEqual(respuesta.json()["errors"]["code"], "error_interno")
        self.assertSinEscrituras()

    def test_la_practica_no_en_curso_multipart_es_409_sin_archivos(self):
        Practica.objects.filter(pk=self.practica.pk).update(
            estado=Practica.Estado.CERRADA
        )

        respuesta = self.alta_multipart()

        self.assertEqual(respuesta.status_code, 409)
        self.assertEqual(respuesta.json()["errors"]["code"], "practica_no_en_curso")
        self.assertSinEscrituras()

    def test_el_alta_json_legada_no_cambia(self):
        respuesta = self.cliente(self.estudiante).post(
            REPORTES.format(self.practica.pk),
            {"semana": 1, "horas_reportadas": 8},
            format="json",
        )

        self.assertEqual(respuesta.status_code, 201)
        self.assertEqual(set(respuesta.json()["data"]), CAMPOS_ALTA)
        reporte = ReporteSemanal.objects.get()
        self.assertEqual(reporte.actividades, "")
        self.assertEqual(EvidenciaReporte.objects.count(), 0)
        self.assertEqual(self.archivos_en_media(), [])

    def test_la_practica_ajena_responde_404_sin_escribir(self):
        respuesta = self.alta_multipart(practica=self.ajena)

        self.assertEqual(respuesta.status_code, 404)
        self.assertEqual(respuesta.json()["errors"]["code"], "no_encontrado")
        self.assertSinEscrituras()


class AutorYEstadoDeEvidenciaTests(EvidenciasFixturesMixin, TestCase):
    """S7: cada evidencia registra quién la subió y su estado de revisión."""

    def decidir(self, accion, usuario=None, cuerpo=None):
        reporte = ReporteSemanal.objects.get(practica=self.practica)
        return self.cliente(usuario or self.tutor).post(
            f"/api/v1/reportes/{reporte.pk}/{accion}/", cuerpo or {}, format="json"
        )

    def estados_y_autores(self):
        return list(
            EvidenciaReporte.objects.order_by("pk").values_list(
                "version", "autor_id", "estado_revision"
            )
        )

    def test_el_alta_registra_al_estudiante_como_autor_y_nace_en_revision(self):
        respuesta = self.alta_multipart(
            {"evidencias": [pdf("uno.pdf"), pdf("dos.pdf", PDF + b"2")]}
        )

        self.assertEqual(respuesta.status_code, 201)
        en_revision = ReporteSemanal.Estado.EN_REVISION
        self.assertEqual(
            self.estados_y_autores(),
            [(1, self.estudiante.pk, en_revision), (1, self.estudiante.pk, en_revision)],
        )

    def test_el_autor_no_se_toma_del_cliente(self):
        respuesta = self.alta_multipart(
            {"autor": self.tutor.pk, "estado_revision": "validado"}
        )

        self.assertRechazo400(
            respuesta,
            {
                "autor": [MENSAJE_CAMPO_NO_ADMITIDO],
                "estado_revision": [MENSAJE_CAMPO_NO_ADMITIDO],
            },
        )
        self.assertSinEscrituras()

    def test_validar_el_reporte_valida_sus_evidencias(self):
        self.alta_multipart()

        respuesta = self.decidir("validar")

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(
            self.estados_y_autores(),
            [(1, self.estudiante.pk, ReporteSemanal.Estado.VALIDADO)],
        )

    def test_devolver_el_reporte_devuelve_sus_evidencias(self):
        self.alta_multipart()

        respuesta = self.decidir("devolver", cuerpo={"observacion": "Falta la firma."})

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(
            self.estados_y_autores(),
            [(1, self.estudiante.pk, ReporteSemanal.Estado.DEVUELTO)],
        )

    def test_una_decision_rechazada_no_cambia_las_evidencias(self):
        self.alta_multipart()

        sin_observacion = self.decidir("devolver", cuerpo={"observacion": " "})
        no_tutor = self.decidir("validar", usuario=self.coordinador)

        self.assertEqual(sin_observacion.status_code, 400)
        self.assertEqual(no_tutor.status_code, 403)
        self.assertEqual(
            self.estados_y_autores(),
            [(1, self.estudiante.pk, ReporteSemanal.Estado.EN_REVISION)],
        )


class ReenvioConEvidenciasTests(EvidenciasFixturesMixin, TestCase):
    """S3 (D5): reenvío opcional con PDFs nuevos; la versión anterior se conserva."""

    def reporte_devuelto(self):
        """Alta multipart (versión 1) y devolución del tutor, ambas por la API."""
        self.assertEqual(
            self.alta_multipart({"evidencias": [pdf("v1.pdf")]}).status_code, 201
        )
        reporte = ReporteSemanal.objects.get()
        respuesta = self.cliente(self.tutor).post(
            DEVOLVER.format(reporte.pk), {"observacion": OBSERVACION}, format="json"
        )
        self.assertEqual(respuesta.status_code, 200)
        return reporte

    def reenviar(self, reporte, datos=None, usuario=None, formato="multipart"):
        return self.cliente(usuario or self.estudiante).post(
            REENVIAR.format(reporte.pk), datos or {}, format=formato
        )

    def estado_guardado(self):
        """Fila del reporte, sus evidencias, sus validaciones y los archivos."""
        return (
            tuple(ReporteSemanal.objects.values_list("pk", "estado")),
            tuple(
                EvidenciaReporte.objects.order_by("pk").values_list(
                    "pk", "version", "nombre", "archivo", "autor_id", "estado_revision"
                )
            ),
            tuple(
                Validacion.objects.order_by("pk").values_list(
                    "pk", "decision", "observacion", "autor_id", "fecha"
                )
            ),
            self.archivos_en_media(),
        )

    def test_el_reenvio_con_pdfs_nuevos_conserva_ambas_versiones_y_la_observacion(
        self,
    ):
        reporte = self.reporte_devuelto()
        anterior = EvidenciaReporte.objects.get()
        devolucion = Validacion.objects.get()

        respuesta = self.reenviar(
            reporte, {"evidencias": [pdf("v2.pdf", PDF + b"v2")]}
        )

        self.assertEqual(respuesta.status_code, 200)
        data = respuesta.json()["data"]
        self.assertEqual(set(data), CAMPOS_TARJETA)
        self.assertEqual(data["estado"], ReporteSemanal.Estado.EN_REVISION)
        reporte.refresh_from_db()
        self.assertEqual(reporte.estado, ReporteSemanal.Estado.EN_REVISION)
        evidencias = list(reporte.evidencias.order_by("pk"))
        self.assertEqual(
            [(e.version, e.nombre) for e in evidencias], [(1, "v1.pdf"), (2, "v2.pdf")]
        )
        self.assertEqual(
            evidencias[0].archivo.name, anterior.archivo.name
        )  # la versión 1 queda intacta
        for evidencia, contenido in zip(evidencias, (PDF, PDF + b"v2"), strict=True):
            with evidencia.archivo.open("rb") as archivo:
                self.assertEqual(archivo.read(), contenido)
        self.assertEqual(len(self.archivos_en_media()), 2)
        self.assertEqual(
            list(Validacion.objects.values_list("pk", "observacion", "fecha")),
            [(devolucion.pk, OBSERVACION, devolucion.fecha)],
        )

    def test_el_reenvio_legado_sin_cuerpo_no_cambia(self):
        reporte = self.reporte_devuelto()
        archivos = self.archivos_en_media()

        respuesta = self.reenviar(reporte, formato="json")

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(set(respuesta.json()["data"]), CAMPOS_TARJETA)
        reporte.refresh_from_db()
        self.assertEqual(reporte.estado, ReporteSemanal.Estado.EN_REVISION)
        self.assertEqual(
            list(EvidenciaReporte.objects.values_list("version", flat=True)), [1]
        )
        self.assertEqual(self.archivos_en_media(), archivos)
        self.assertEqual(Validacion.objects.count(), 1)

    def test_un_pdf_invalido_en_el_reenvio_no_escribe_nada(self):
        reporte = self.reporte_devuelto()
        antes = self.estado_guardado()
        casos = (
            (
                pdf_de(MAX_INFORME_BYTES + 1, "pesado.pdf"),
                MENSAJE_ARCHIVO_TAMANO.format(nombre="pesado.pdf"),
            ),
            (pdf("falso.pdf", NO_PDF), MENSAJE_ARCHIVO_PDF.format(nombre="falso.pdf")),
        )
        for archivo, mensaje in casos:
            with self.subTest(nombre=archivo.name):
                respuesta = self.reenviar(
                    reporte, {"evidencias": [pdf("bueno.pdf"), archivo]}
                )
                self.assertRechazo400(respuesta, {"evidencias": [mensaje]})
                self.assertEqual(self.estado_guardado(), antes)

    def test_un_fallo_al_guardar_en_el_reenvio_no_deja_archivos(self):
        reporte = self.reporte_devuelto()
        antes = self.estado_guardado()

        with (
            mock.patch.object(
                FileSystemStorage, "_save", side_effect=OSError("disco lleno")
            ),
            self.assertLogs("apps.contrato.exceptions", "ERROR"),
        ):
            respuesta = self.reenviar(reporte, {"evidencias": [pdf("v2.pdf")]})

        self.assertEqual(respuesta.status_code, 500)
        self.assertEqual(respuesta.json()["errors"]["code"], "error_interno")
        self.assertEqual(self.estado_guardado(), antes)

    def test_el_reenvio_multipart_sin_evidencias_se_rechaza(self):
        reporte = self.reporte_devuelto()
        antes = self.estado_guardado()

        respuesta = self.reenviar(reporte, {"actividades": "otra cosa"})

        self.assertRechazo400(respuesta, {"evidencias": [MENSAJE_SIN_EVIDENCIAS]})
        self.assertEqual(self.estado_guardado(), antes)

    def test_el_reenvio_con_pdfs_de_un_reporte_no_devuelto_es_409_sin_archivos(self):
        self.assertEqual(self.alta_multipart().status_code, 201)
        reporte = ReporteSemanal.objects.get()
        antes = self.estado_guardado()

        respuesta = self.reenviar(reporte, {"evidencias": [pdf("v2.pdf")]})

        self.assertEqual(respuesta.status_code, 409)
        self.assertEqual(respuesta.json()["errors"]["code"], "reporte_no_devuelto")
        self.assertEqual(self.estado_guardado(), antes)

    def test_otro_estudiante_recibe_404_sin_archivos(self):
        reporte = self.reporte_devuelto()
        antes = self.estado_guardado()

        respuesta = self.reenviar(
            reporte, {"evidencias": [pdf("v2.pdf")]}, usuario=self.par
        )

        self.assertEqual(respuesta.status_code, 404)
        self.assertEqual(respuesta.json()["errors"]["code"], "no_encontrado")
        self.assertEqual(self.estado_guardado(), antes)

    def test_el_reenvio_con_pdfs_de_un_alta_json_guarda_la_version_2(self):
        """D1': sin evidencias la versión vigente es 1, así que la entrega nueva es 2."""
        reporte = ReporteSemanal.objects.create(
            practica=self.practica,
            semana=1,
            horas_reportadas=8,
            estado=ReporteSemanal.Estado.DEVUELTO,
        )

        respuesta = self.reenviar(reporte, {"evidencias": [pdf("v2.pdf")]})

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(
            list(reporte.evidencias.values_list("version", "nombre")), [(2, "v2.pdf")]
        )
        self.assertEqual(len(self.archivos_en_media()), 1)


class ListaYDetalleTests(EvidenciasFixturesMixin, TestCase):
    """S2 (D6, D7): lista acotada y detalle ampliado con versiones e historial."""

    def entregar_dos_versiones(self):
        """Alta v1, devolución del tutor y reenvío v2, todo por la API."""
        self.assertEqual(
            self.alta_multipart({"evidencias": [pdf("v1.pdf")]}).status_code, 201
        )
        reporte = ReporteSemanal.objects.get()
        self.assertEqual(
            self.cliente(self.tutor)
            .post(DEVOLVER.format(reporte.pk), {"observacion": OBSERVACION}, format="json")
            .status_code,
            200,
        )
        self.assertEqual(
            self.cliente(self.estudiante)
            .post(
                REENVIAR.format(reporte.pk),
                {"evidencias": [pdf("v2a.pdf"), pdf("v2b.pdf", PDF + b"b")]},
                format="multipart",
            )
            .status_code,
            200,
        )
        return reporte

    def assertDetalleAmpliado(self, data, reporte):
        self.assertEqual(set(data), CAMPOS_DETALLE)
        self.assertEqual(
            (data["id"], data["semana"], data["horas_reportadas"], data["estado"]),
            (reporte.pk, 1, 8, ReporteSemanal.Estado.EN_REVISION),
        )
        self.assertTrue(data["fecha_registro"])
        # Semántica legada: en revisión no se publica la devolución vigente.
        self.assertIsNone(data["devolucion"])
        self.assertEqual(data["actividades"], ACTIVIDADES)
        self.assertEqual(data["version"], 2)
        evidencias = sorted(data["evidencias"], key=lambda fila: fila["id"])
        filas = list(EvidenciaReporte.objects.order_by("pk"))
        self.assertEqual(
            [
                (e["id"], e["version"], e["nombre"], e["tamano_bytes"], e["descarga"])
                for e in evidencias
            ],
            [
                (
                    fila.pk,
                    fila.version,
                    fila.nombre,
                    fila.tamano_bytes,
                    DESCARGA.format(reporte.pk, fila.pk),
                )
                for fila in filas
            ],
        )
        self.assertEqual(
            [(e["version"], e["nombre"]) for e in evidencias],
            [(1, "v1.pdf"), (2, "v2a.pdf"), (2, "v2b.pdf")],
        )
        for evidencia in evidencias:
            self.assertEqual(set(evidencia), CAMPOS_EVIDENCIA)
            self.assertTrue(evidencia["subida_en"])
        self.assertEqual(len(data["devoluciones"]), 1)
        self.assertEqual(
            (data["devoluciones"][0]["observacion"], data["devoluciones"][0]["autor_id"]),
            (OBSERVACION, self.tutor.pk),
        )
        self.assertTrue(data["devoluciones"][0]["fecha"])
        # Sin URL pública: ninguna ruta de almacenamiento sale en la respuesta.
        self.assertNotIn("reportes_evidencias", str(data))

    def autores_y_estados(self, reporte):
        data = self.cliente(self.estudiante).get(DETALLE.format(reporte.pk)).json()[
            "data"
        ]
        return [
            (e["version"], e["nombre"], e["autor_id"], e["estado_revision"])
            for e in sorted(data["evidencias"], key=lambda fila: fila["id"])
        ]

    def test_al_reenviar_cada_version_conserva_su_autor_y_su_estado(self):
        reporte = self.entregar_dos_versiones()

        en_revision = ReporteSemanal.Estado.EN_REVISION
        devuelto = ReporteSemanal.Estado.DEVUELTO
        self.assertEqual(
            self.autores_y_estados(reporte),
            [
                (1, "v1.pdf", self.estudiante.pk, devuelto),
                (2, "v2a.pdf", self.estudiante.pk, en_revision),
                (2, "v2b.pdf", self.estudiante.pk, en_revision),
            ],
        )

    def test_validar_tras_el_reenvio_solo_cambia_la_version_vigente(self):
        reporte = self.entregar_dos_versiones()

        respuesta = self.cliente(self.tutor).post(VALIDAR.format(reporte.pk))

        self.assertEqual(respuesta.status_code, 200)
        devuelto = ReporteSemanal.Estado.DEVUELTO
        validado = ReporteSemanal.Estado.VALIDADO
        self.assertEqual(
            self.autores_y_estados(reporte),
            [
                (1, "v1.pdf", self.estudiante.pk, devuelto),
                (2, "v2a.pdf", self.estudiante.pk, validado),
                (2, "v2b.pdf", self.estudiante.pk, validado),
            ],
        )

    def test_el_detalle_ampliado_trae_actividades_versiones_e_historial(self):
        reporte = self.entregar_dos_versiones()

        for actor in (self.estudiante, self.tutor, self.coordinador):
            with self.subTest(actor=actor.username):
                respuesta = self.cliente(actor).get(DETALLE.format(reporte.pk))
                self.assertEqual(respuesta.status_code, 200)
                self.assertDetalleAmpliado(respuesta.json()["data"], reporte)

    def test_el_detalle_devuelto_conserva_la_devolucion_legada(self):
        self.assertEqual(self.alta_multipart().status_code, 201)
        reporte = ReporteSemanal.objects.get()
        self.cliente(self.tutor).post(
            DEVOLVER.format(reporte.pk), {"observacion": OBSERVACION}, format="json"
        )

        data = self.cliente(self.estudiante).get(DETALLE.format(reporte.pk)).json()[
            "data"
        ]

        self.assertEqual(data["devolucion"], data["devoluciones"][-1])
        self.assertEqual(data["devolucion"]["observacion"], OBSERVACION)
        self.assertEqual(data["version"], 1)

    def test_el_dueno_lista_sus_reportes_con_el_detalle_ampliado(self):
        reporte = self.entregar_dos_versiones()
        ReporteSemanal.objects.create(
            practica=self.practica, semana=2, horas_reportadas=4
        )

        for actor in (self.estudiante, self.tutor):
            with self.subTest(actor=actor.username):
                respuesta = self.cliente(actor).get(REPORTES.format(self.practica.pk))
                self.assertEqual(respuesta.status_code, 200)
                cuerpo = respuesta.json()
                self.assertIs(cuerpo["success"], True)
                self.assertEqual([fila["semana"] for fila in cuerpo["data"]], [1, 2])
                self.assertDetalleAmpliado(cuerpo["data"][0], reporte)
                legado = cuerpo["data"][1]
                self.assertEqual(
                    (legado["actividades"], legado["version"], legado["evidencias"]),
                    ("", 1, []),
                )

    def test_la_lista_de_una_practica_ajena_responde_404(self):
        ReporteSemanal.objects.create(practica=self.ajena, semana=1, horas_reportadas=4)

        respuesta = self.cliente(self.estudiante).get(REPORTES.format(self.ajena.pk))

        self.assertEqual(respuesta.status_code, 404)
        self.assertEqual(
            respuesta.json(),
            {
                "success": False,
                "message": "Recurso no encontrado.",
                "data": None,
                "errors": {"detail": "No encontrado.", "code": "no_encontrado"},
                "meta": {},
            },
        )

    def test_la_lista_sin_token_responde_401(self):
        respuesta = self.cliente().get(REPORTES.format(self.practica.pk))

        self.assertEqual(respuesta.status_code, 401)
        self.assertEqual(respuesta.json()["errors"]["code"], "no_autenticado")
        self.assertIsNone(respuesta.json()["data"])

    def test_el_alta_sigue_siendo_solo_del_estudiante(self):
        respuesta = self.alta_multipart(usuario=self.tutor)

        self.assertEqual(respuesta.status_code, 403)
        self.assertEqual(respuesta.json()["errors"]["code"], "permiso_denegado")
        self.assertSinEscrituras()


class ConsultasAcotadasTests(EvidenciasFixturesMixin, TestCase):
    """S2 (T9): la lista y el detalle no hacen consultas extra por reporte."""

    def reporte_devuelto(self, semana, evidencias=1, devoluciones=1):
        """Reporte «devuelto» con sus evidencias y devoluciones, sin archivos."""
        reporte = ReporteSemanal.objects.create(
            practica=self.practica,
            semana=semana,
            horas_reportadas=8,
            actividades=ACTIVIDADES,
            estado=ReporteSemanal.Estado.DEVUELTO,
        )
        for version in range(1, evidencias + 1):
            EvidenciaReporte.objects.create(
                reporte=reporte,
                version=version,
                autor=self.estudiante,
                archivo=f"reportes_evidencias/v{version}.pdf",
                nombre=f"v{version}.pdf",
                tamano_bytes=len(PDF),
            )
        for _ in range(devoluciones):
            Validacion.objects.create(
                practica=self.practica,
                reporte=reporte,
                decision=Validacion.Decision.DEVUELTO,
                observacion=OBSERVACION,
                autor=self.tutor,
            )
        return reporte

    def consultas(self, ruta):
        cliente = self.cliente(self.estudiante)
        with CaptureQueriesContext(connection) as capturadas:
            respuesta = cliente.get(ruta)
        self.assertEqual(respuesta.status_code, 200)
        return len(capturadas)

    def test_la_lista_hace_las_mismas_consultas_con_1_o_3_reportes(self):
        ruta = REPORTES.format(self.practica.pk)
        self.reporte_devuelto(1)
        con_uno = self.consultas(ruta)
        self.reporte_devuelto(2, evidencias=3, devoluciones=2)
        self.reporte_devuelto(3, evidencias=2, devoluciones=3)

        self.assertEqual(self.consultas(ruta), con_uno)
        with self.assertNumQueries(con_uno):
            datos = self.cliente(self.estudiante).get(ruta).json()["data"]
        self.assertEqual(
            [(f["version"], len(f["evidencias"]), len(f["devoluciones"])) for f in datos],
            [(1, 1, 1), (3, 3, 2), (2, 2, 3)],
        )
        self.assertEqual(con_uno, CONSULTAS_LISTA)

    def test_el_detalle_hace_las_mismas_consultas_con_1_o_3_versiones(self):
        uno = self.reporte_devuelto(1)
        tres = self.reporte_devuelto(2, evidencias=3, devoluciones=3)

        con_uno = self.consultas(DETALLE.format(uno.pk))

        self.assertEqual(self.consultas(DETALLE.format(tres.pk)), con_uno)
        self.assertEqual(con_uno, CONSULTAS_DETALLE)


class DescargaEvidenciaTests(EvidenciasFixturesMixin, TestCase):
    """S4 (D8): descarga autenticada con el alcance de filas, sin URL pública."""

    def reporte_con_pdf(self, semana=1, contenido=PDF, nombre="semana.pdf"):
        respuesta = self.alta_multipart(
            {"semana": semana, "evidencias": [pdf(nombre, contenido)]}
        )
        self.assertEqual(respuesta.status_code, 201)
        reporte = ReporteSemanal.objects.get(pk=respuesta.json()["data"]["id"])
        return reporte, reporte.evidencias.get()

    def descargar(self, usuario, reporte_id, evidencia_id):
        return self.cliente(usuario).get(DESCARGA.format(reporte_id, evidencia_id))

    def assertNoEncontrado(self, respuesta):
        self.assertEqual(respuesta.status_code, 404)
        self.assertEqual(
            respuesta.json(),
            {
                "success": False,
                "message": "Recurso no encontrado.",
                "data": None,
                "errors": {"detail": "No encontrado.", "code": "no_encontrado"},
                "meta": {},
            },
        )

    def test_el_dueno_descarga_el_pdf_exacto_desde_la_ruta_del_detalle(self):
        contenido = PDF + b"bytes exactos"
        reporte, evidencia = self.reporte_con_pdf(contenido=contenido)
        detalle = self.cliente(self.estudiante).get(DETALLE.format(reporte.pk))
        ruta = detalle.json()["data"]["evidencias"][0]["descarga"]

        for actor in (self.estudiante, self.tutor):
            with self.subTest(actor=actor.username):
                respuesta = self.cliente(actor).get(ruta)
                self.assertEqual(respuesta.status_code, 200)
                self.assertEqual(respuesta["Content-Type"], "application/pdf")
                self.assertEqual(
                    respuesta["Content-Disposition"],
                    'attachment; filename="semana.pdf"',
                )
                self.assertEqual(b"".join(respuesta.streaming_content), contenido)
                respuesta.close()
        self.assertEqual(ruta, DESCARGA.format(reporte.pk, evidencia.pk))

    def test_una_evidencia_sin_archivo_guardado_responde_el_mismo_404(self):
        """S4: un archivo ausente en el almacenamiento no es un 500 ni revela nada."""
        reporte, evidencia = self.reporte_con_pdf()
        evidencia.archivo.storage.delete(evidencia.archivo.name)

        self.assertNoEncontrado(
            self.descargar(self.estudiante, reporte.pk, evidencia.pk)
        )
        self.assertEqual(EvidenciaReporte.objects.filter(pk=evidencia.pk).count(), 1)

    def test_la_practica_ajena_responde_el_mismo_404_que_un_id_inexistente(self):
        reporte, evidencia = self.reporte_con_pdf()

        self.assertNoEncontrado(self.descargar(self.par, reporte.pk, evidencia.pk))
        self.assertNoEncontrado(self.descargar(self.estudiante, reporte.pk, 999_999))
        self.assertNoEncontrado(self.descargar(self.estudiante, 999_999, evidencia.pk))

    def test_la_evidencia_de_otro_reporte_responde_404(self):
        primero, _ = self.reporte_con_pdf(semana=1)
        _, ajena = self.reporte_con_pdf(semana=2, nombre="semana-2.pdf")

        self.assertNoEncontrado(self.descargar(self.estudiante, primero.pk, ajena.pk))

    def test_tutor_de_entidad_y_director_de_la_carrera_listan_y_descargan(self):
        """S4 (T10): el alcance de T019 para la entidad laboral y la carrera."""
        tutor_entidad = crear_usuario("entidad1", Usuario.Rol.TUTOR_ENTIDAD)
        Practica.objects.filter(pk=self.practica.pk).update(tutor_entidad=tutor_entidad)
        director = crear_usuario("director1", Usuario.Rol.DIRECTOR, self.carrera)
        reporte, evidencia = self.reporte_con_pdf(contenido=PDF + b"alcance")

        for actor in (tutor_entidad, director):
            with self.subTest(actor=actor.username):
                lista = self.cliente(actor).get(REPORTES.format(self.practica.pk))
                self.assertEqual(lista.status_code, 200)
                self.assertEqual(
                    [e["id"] for e in lista.json()["data"][0]["evidencias"]],
                    [evidencia.pk],
                )
                respuesta = self.descargar(actor, reporte.pk, evidencia.pk)
                self.assertEqual(respuesta.status_code, 200)
                self.assertEqual(
                    b"".join(respuesta.streaming_content), PDF + b"alcance"
                )
                respuesta.close()

    def test_tutor_de_otra_entidad_y_director_de_otra_carrera_reciben_404(self):
        """S4 (T10): fuera del alcance la lista y la descarga responden el 404."""
        otra_carrera = Carrera.objects.create(codigo="ING-CIV", nombre="Ingeniería Civil")
        otro_tutor = crear_usuario("entidad2", Usuario.Rol.TUTOR_ENTIDAD)
        Practica.objects.filter(pk=self.ajena.pk).update(tutor_entidad=otro_tutor)
        otro_director = crear_usuario("director2", Usuario.Rol.DIRECTOR, otra_carrera)
        reporte, evidencia = self.reporte_con_pdf()

        for actor in (otro_tutor, otro_director):
            with self.subTest(actor=actor.username):
                self.assertNoEncontrado(
                    self.cliente(actor).get(REPORTES.format(self.practica.pk))
                )
                self.assertNoEncontrado(
                    self.descargar(actor, reporte.pk, evidencia.pk)
                )

    def test_sin_token_responde_401(self):
        reporte, evidencia = self.reporte_con_pdf()

        respuesta = self.descargar(None, reporte.pk, evidencia.pk)

        self.assertEqual(respuesta.status_code, 401)
        self.assertEqual(
            respuesta.json(),
            {
                "success": False,
                "message": "Autenticación requerida.",
                "data": None,
                "errors": {
                    "detail": "Se requiere autenticación.",
                    "code": "no_autenticado",
                },
                "meta": {},
            },
        )


class OpenApiEvidenciasTests(SimpleTestCase):
    """S2/S4 (D9): el OpenAPI fija el multipart binario y la descarga PDF."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.esquema = SchemaGenerator().get_schema(request=None, public=True)

    def componente(self, referencia):
        return self.esquema["components"]["schemas"][referencia.rsplit("/", 1)[-1]]

    def assertEvidenciasBinarias(self, contenido):
        componente = self.componente(contenido["multipart/form-data"]["schema"]["$ref"])
        self.assertEqual(
            componente["properties"]["evidencias"],
            {
                "type": "array",
                "items": {"type": "string", "format": "binary"},
                "writeOnly": True,
            },
        )
        self.assertIn("evidencias", componente["required"])
        return componente

    def test_el_alta_documenta_json_legado_y_multipart_con_pdfs(self):
        operacion = self.esquema["paths"]["/api/v1/practicas/{practica_id}/reportes/"][
            "post"
        ]
        contenido = operacion["requestBody"]["content"]
        self.assertEqual(
            contenido["application/json"]["schema"],
            {"$ref": "#/components/schemas/ReporteSemanal"},
        )
        componente = self.assertEvidenciasBinarias(contenido)
        self.assertLessEqual(
            {"semana", "horas_reportadas", "actividades", "evidencias"},
            set(componente["required"]),
        )
        self.assertEqual(componente["properties"]["actividades"]["type"], "string")
        self.assertEqual(
            operacion["responses"]["201"]["content"]["application/json"]["schema"],
            {"$ref": "#/components/schemas/ReporteSemanal"},
        )

    def test_el_reenvio_documenta_el_multipart_opcional(self):
        operacion = self.esquema["paths"]["/api/v1/reportes/{reporte_id}/reenviar/"][
            "post"
        ]
        self.assertEvidenciasBinarias(operacion["requestBody"]["content"])
        self.assertNotIn("required", operacion["requestBody"])

    def test_la_descarga_documenta_un_pdf_binario(self):
        operacion = self.esquema["paths"][
            "/api/v1/reportes/{reporte_id}/evidencias/{evidencia_id}/"
        ]["get"]
        self.assertEqual(
            operacion["responses"]["200"]["content"],
            {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
        )
        self.assertLessEqual({"200", "401", "404"}, set(operacion["responses"]))

    def test_la_lista_y_el_detalle_documentan_el_detalle_ampliado(self):
        rutas = self.esquema["paths"]
        lista = rutas["/api/v1/practicas/{practica_id}/reportes/"]["get"]
        self.assertEqual(
            lista["responses"]["200"]["content"]["application/json"]["schema"],
            {"type": "array", "items": {"$ref": "#/components/schemas/ReporteDetalle"}},
        )
        detalle = self.componente("ReporteDetalle")
        self.assertLessEqual(CAMPOS_DETALLE, set(detalle["properties"]))
        evidencia = self.componente(
            detalle["properties"]["evidencias"]["items"]["$ref"]
        )
        self.assertEqual(set(evidencia["properties"]), CAMPOS_EVIDENCIA)
