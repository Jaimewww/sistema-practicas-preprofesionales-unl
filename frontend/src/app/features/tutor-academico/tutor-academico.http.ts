import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, map, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiClient } from '../../core/api/api-client';
import { ApiError } from '../../core/api/envelope';

/** Mensajes de la descarga: con `blob` el cuerpo del error no es el sobre JSON, así que se mapea por estado. */
export function errorDeDescarga(status: number): ApiError {
  const [code, detail] =
    status === 0 ? ['red', 'No se pudo conectar con el servidor.']
    : status === 401 ? ['no_autenticado', 'Tu sesión terminó. Vuelve a iniciar sesión.']
    : status === 403 ? ['prohibido', 'No tienes permiso para descargar este archivo.']
    : status === 404 ? ['no_encontrado', 'El archivo ya no está disponible.']
    : ['descarga', 'No se pudo descargar el archivo.'];
  return new ApiError(status, code, detail);
}

/**
 * `descarga` es una ruta absoluta del API (ya incluye `/api/v1`). Se resuelve contra el origen de
 * `apiBaseUrl` y se rechaza cualquier otra cosa: el Bearer nunca debe viajar a otro origen.
 */
export function urlDeDescarga(descarga: string): string | null {
  if (typeof descarga !== 'string' || !descarga.startsWith('/') || descarga.startsWith('//') || descarga.includes('\\')) return null;
  try {
    const base = new URL(environment.apiBaseUrl);
    const url = new URL(descarga, base);
    return url.origin === base.origin ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Adaptador HTTP del tutor académico (cola de pendientes y revisión de reportes e informes).
 * Solo habla con el API real: no cae al demo ni inventa datos.
 *
 *   GET  /pendientes/                       -> reportes e informes en revisión
 *   GET  /reportes/{id}/                    -> detalle del reporte
 *   GET  /practicas/{id}/informe-final/     -> última versión del informe (404 si no hay)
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

  reporte(id: number): Observable<ReporteDetalle> {
    return this.api.get<ReporteDetalle>(`/reportes/${id}/`);
  }

  /** Un 404 llega como `ApiError(404)`: significa que la práctica todavía no tiene informe. */
  informe(practicaId: number): Observable<InformeDetalle> {
    return this.api.get<InformeDetalle>(`/practicas/${practicaId}/informe-final/`);
  }

  /** Descarga el PDF como `blob` por el cliente autenticado (el interceptor agrega el Bearer). */
  descargarEvidencia(descarga: string): Observable<Blob> {
    const url = urlDeDescarga(descarga);
    if (url === null) return throwError(() => errorDeDescarga(-1));
    return this.http.get(url, { responseType: 'blob' }).pipe(catchError((e: { status?: number }) => throwError(() => (e instanceof ApiError ? errorDeDescarga(e.status) : errorDeDescarga(e?.status ?? 0)))));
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
