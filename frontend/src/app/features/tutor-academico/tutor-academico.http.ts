import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { descargarBlob } from '../../core/api/descarga';

/**
 * Adaptador HTTP del tutor académico (cola de pendientes y revisión de reportes e informes).
 * Solo habla con el API real: no cae al demo ni inventa datos.
 *
 *   GET  /pendientes/                       -> reportes e informes en revisión
 *   GET  /practicas/                        -> prácticas asignadas al tutor
 *   GET  /practicas/{id}/                   -> detalle básico de una práctica
 *   GET  /reportes/{id}/                    -> detalle del reporte
 *   GET  /practicas/{id}/informe-final/     -> última versión del informe (404 si no hay)
 *   POST /practicas/{id}/evaluacion/        -> registra la evaluación final (RF-17, C-11)
 *   POST /reportes/{id}/validar|devolver/   (devolver exige `observacion`)
 *   POST /informes-estudiante/{id}/validar|devolver/
 */
@Injectable()
export class TutorAcademicoHttp {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  /** Cola en el orden del API; `tipo` se deriva de la presencia de `clave` (solo los informes la traen). */
  pendientes(): Observable<PendienteReal[]> {
    return this.api
      .get<PendienteCrudo[]>('/pendientes/')
      .pipe(map((lista) => lista.map((p) => ('clave' in p && p.clave ? { ...p, tipo: 'informe' as const } : { ...p, tipo: 'reporte' as const }) as PendienteReal)));
  }

  /** Prácticas visibles para el tutor académico autenticado. */
  practicas(): Observable<PracticaResumenReal[]> {
    return this.api.get<PracticaResumenReal[]>('/practicas/');
  }

  /** Detalle básico de una práctica visible para el tutor. */
  practica(practicaId: number): Observable<PracticaResumenReal> {
    return this.api.get<PracticaResumenReal>(`/practicas/${practicaId}/`);
  }

  reporte(id: number): Observable<ReporteDetalle> {
    return this.api.get<ReporteDetalle>(`/reportes/${id}/`);
  }

  /** Un 404 llega como `ApiError(404)`: significa que la práctica todavía no tiene informe. */
  informe(practicaId: number): Observable<InformeDetalle> {
    return this.api.get<InformeDetalle>(`/practicas/${practicaId}/informe-final/`);
  }

  /** Registra la evaluación final (C-11): solo envía `porcentaje`; el servidor calcula `resultado`. */
  registrarEvaluacion(practicaId: number, porcentaje: number | string): Observable<EvaluacionFinalReal> {
    return this.api.post<EvaluacionFinalReal>(`/practicas/${practicaId}/evaluacion/`, { porcentaje });
  }

  /** Descarga el PDF como `blob` por el cliente autenticado (el interceptor agrega el Bearer). */
  descargarEvidencia(descarga: string): Observable<Blob> {
    return descargarBlob(this.http, descarga);
  }

  decidirReporte(id: number, accion: AccionRevision, observacion = ''): Observable<unknown> {
    return this.api.post<unknown>(`/reportes/${id}/${accion}/`, accion === 'devolver' ? { observacion } : undefined);
  }

  decidirInforme(id: number, accion: AccionRevision, observacion = ''): Observable<unknown> {
    return this.api.post<unknown>(`/informes-estudiante/${id}/${accion}/`, accion === 'devolver' ? { observacion } : undefined);
  }
}

export type AccionRevision = 'validar' | 'devolver';

export interface ReportePendiente {
  id: number;
  practica_id: number;
  semana: number;
  horas_reportadas: number | string;
  estado: string;
}

export interface InformePendiente {
  clave: string;
  id: number;
  practica_id: number;
  version: number;
  estado: string;
}

type PendienteCrudo = ReportePendiente | InformePendiente;

export type PendienteReal = (ReportePendiente & { tipo: 'reporte' }) | (InformePendiente & { tipo: 'informe' });

export interface EvidenciaReal {
  id: number;
  version: number;
  autor_id?: number;
  estado_revision?: string;
  nombre: string;
  tamano_bytes: number;
  subida_en?: string;
  descarga: string;
}

export interface ReporteDetalle {
  id: number;
  semana: number;
  horas_reportadas: number | string;
  estado: string;
  fecha_registro: string;
  devolucion: unknown;
  actividades: string;
  version: number;
  evidencias: EvidenciaReal[];
  devoluciones: unknown[];
}

export interface InformeDetalle {
  id: number;
  version: number;
  estado: string;
  fecha: string;
  devolucion: unknown;
}

/** `PracticaCardSerializer`: proyección mínima de una práctica visible para el tutor. */
export interface PracticaResumenReal {
  id: number;
  estudiante_id: number;
  tipo: 'laboral' | 'comunitaria';
  subtipo: string;
  estado: string;
  horas_requeridas: number;
}

/** `EvaluacionFinalSerializer`: respuesta 201 de `POST /api/v1/practicas/{id}/evaluacion/`. */
export interface EvaluacionFinalReal {
  id: number;
  practica_id: number;
  porcentaje: string;
  resultado: 'aprobada' | 'no_aprobada';
  autor_id: number;
  fecha: string;
}
