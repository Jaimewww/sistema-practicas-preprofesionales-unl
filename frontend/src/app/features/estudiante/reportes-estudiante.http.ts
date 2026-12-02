import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { descargarBlob } from '../../core/api/descarga';
import type { EstadoReporte, HorasPractica, Reporte } from '../reportes/reporte.model';
import type { EvidenciaReal } from '../tutor-academico/tutor-academico.http';

/**
 * Adaptador HTTP de los reportes semanales del estudiante (C-03, RF-18). Solo habla con el
 * API real: no cae al demo ni inventa datos.
 *
 * Contrato verificado en el backend (`backend/apps/reportes/api.py`, docs/api.md §5–5.3):
 *   GET  /practicas/{id}/reportes/                 -> detalles ordenados por semana
 *   POST /practicas/{id}/reportes/  multipart      -> 201 `Reporte`
 *        `semana`, `horas_reportadas`, `actividades` y `evidencias` (clave repetida, PDF ≤ 5 MB)
 *   GET  /reportes/{id}/                           -> detalle con evidencias y devoluciones
 *   POST /reportes/{id}/reenviar/   vacío o multipart solo con `evidencias` -> 200
 *        (409 `reporte_no_devuelto` si el reporte no está devuelto)
 *   GET  /practicas/{id}/horas/                    -> horas acumuladas
 *   GET  /reportes/{id}/evidencias/{eid}/          -> PDF como blob (sin `/archivo/`)
 *
 * Los cuerpos multipart van como FormData sin `Content-Type`: el navegador pone el borde.
 */
@Injectable()
export class ReportesEstudianteHttp {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  reportes(practicaId: number): Observable<ReporteEstudiante[]> {
    return this.api.get<ReporteEstudiante[]>(`/practicas/${practicaId}/reportes/`);
  }

  reporte(id: number): Observable<ReporteEstudiante> {
    return this.api.get<ReporteEstudiante>(`/reportes/${id}/`);
  }

  horas(practicaId: number): Observable<HorasPractica> {
    return this.api.get<HorasPractica>(`/practicas/${practicaId}/horas/`);
  }

  crear(practicaId: number, nuevo: NuevoReporteEstudiante): Observable<Reporte> {
    const cuerpo = new FormData();
    cuerpo.append('semana', String(nuevo.semana));
    cuerpo.append('horas_reportadas', String(nuevo.horas_reportadas));
    cuerpo.append('actividades', nuevo.actividades);
    for (const archivo of nuevo.evidencias) cuerpo.append('evidencias', archivo);
    return this.api.post<Reporte>(`/practicas/${practicaId}/reportes/`, cuerpo);
  }

  /** Reenvía un reporte devuelto; con archivos, el backend los guarda como la versión siguiente. */
  reenviar(id: number, evidencias: File[] = []): Observable<ReporteReenviado> {
    let cuerpo: FormData | null = null;
    if (evidencias.length > 0) {
      cuerpo = new FormData();
      for (const archivo of evidencias) cuerpo.append('evidencias', archivo);
    }
    return this.api.post<ReporteReenviado>(`/reportes/${id}/reenviar/`, cuerpo);
  }

  descargarEvidencia(descarga: string): Observable<Blob> {
    return descargarBlob(this.http, descarga);
  }
}

/** Límite del backend por evidencia (ADR 0005): PDF de hasta 5 MB. */
const TAMANO_MAXIMO_EVIDENCIA = 5 * 1024 * 1024;

/** Valida las evidencias con los límites del backend; devuelve el primer error o `null`. */
export function errorDeEvidencias(archivos: File[], obligatorias: boolean): string | null {
  if (obligatorias && archivos.length === 0) return 'Adjunte al menos un archivo PDF.';
  if (archivos.some((a) => !a.name.toLowerCase().endsWith('.pdf'))) return 'Solo se aceptan archivos PDF.';
  if (archivos.some((a) => a.size > TAMANO_MAXIMO_EVIDENCIA)) return 'Cada PDF puede pesar hasta 5 MB.';
  return null;
}

/** Lo que el formulario entrega para crear un reporte con actividades y PDFs. */
export interface NuevoReporteEstudiante {
  semana: number;
  horas_reportadas: number;
  actividades: string;
  evidencias: File[];
}

/** `DevolucionSerializer`: observación del tutor al devolver el reporte. */
export interface DevolucionReporte {
  observacion: string;
  autor_id: number;
  fecha: string;
}

/** Detalle de `GET /reportes/{id}/`; también es cada ítem de la lista de la práctica. */
export interface ReporteEstudiante {
  id: number;
  semana: number;
  horas_reportadas: number | string;
  estado: EstadoReporte;
  fecha_registro: string;
  /** Solo mientras el reporte está devuelto; `null` tras reenviar. */
  devolucion: DevolucionReporte | null;
  actividades: string;
  /** Mayor versión entre las evidencias (1 si no hay). */
  version: number;
  /** Evidencias de todas las versiones. */
  evidencias: EvidenciaReal[];
  /** Historial completo de devoluciones, de la más antigua a la última. */
  devoluciones: DevolucionReporte[];
  /** Confirmación del tutor de la entidad; `null` mientras no confirme. */
  confirmacion: ConfirmacionReporte | null;
}

/** Confirmación del tutor de la entidad receptora sobre el reporte. */
export interface ConfirmacionReporte {
  tutor_entidad_id: number;
  fecha: string;
}

/** Respuesta 200 de `POST /reportes/{id}/reenviar/`. */
export interface ReporteReenviado {
  id: number;
  practica_id: number;
  semana: number;
  horas_reportadas: number | string;
  estado: EstadoReporte;
}
