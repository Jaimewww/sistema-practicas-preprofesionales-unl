import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';

/**
 * Adaptador HTTP del tutor de la entidad. Solo habla con el API real: no cae al demo ni inventa datos.
 *
 *   GET  /practicas/                        -> sus prácticas laborales
 *   GET  /practicas/{id}/reportes/          -> reportes de una práctica (con `confirmacion`)
 *   GET  /reportes/{id}/                    -> detalle del reporte
 *   POST /reportes/{id}/confirmacion/       -> sin cuerpo; 409 `confirmacion_duplicada` si ya estaba confirmado
 */
@Injectable()
export class TutorEntidadHttp {
  private readonly api = inject(ApiClient);

  practicas(): Observable<PracticaEntidad[]> {
    return this.api.get<PracticaEntidad[]>('/practicas/');
  }

  reportesDePractica(id: number): Observable<ReporteEntidad[]> {
    return this.api.get<ReporteEntidad[]>(`/practicas/${id}/reportes/`);
  }

  reporte(id: number): Observable<ReporteEntidad> {
    return this.api.get<ReporteEntidad>(`/reportes/${id}/`);
  }

  confirmar(id: number): Observable<ConfirmacionCreada> {
    return this.api.post<ConfirmacionCreada>(`/reportes/${id}/confirmacion/`, undefined);
  }
}

export interface PracticaEntidad {
  id: number;
  estudiante_id: number;
  tipo: string;
  subtipo: string;
  estado: string;
  horas_requeridas: number | string;
}

export interface EvidenciaEntidad {
  id: number;
  version: number;
  nombre: string;
  tamano_bytes: number;
  descarga: string;
}

export interface ConfirmacionReporte {
  tutor_entidad_id: number;
  fecha: string;
}

export interface ReporteEntidad {
  id: number;
  semana: number;
  horas_reportadas: number | string;
  estado: string;
  fecha_registro: string;
  devolucion: unknown;
  actividades: string;
  version: number;
  evidencias: EvidenciaEntidad[];
  devoluciones: unknown[];
  confirmacion: ConfirmacionReporte | null;
}

export interface ConfirmacionCreada {
  id: number;
  reporte_id: number;
  tutor_entidad_id: number;
  fecha: string;
}
