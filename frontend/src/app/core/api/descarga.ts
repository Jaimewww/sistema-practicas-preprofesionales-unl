import type { HttpClient } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiError } from './envelope';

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
 * Descarga un archivo del API como `blob` por el `HttpClient` autenticado (el interceptor agrega
 * el Bearer). La respuesta no viene en envelope, por eso no pasa por `ApiClient`.
 */
export function descargarBlob(http: HttpClient, descarga: string): Observable<Blob> {
  const url = urlDeDescarga(descarga);
  if (url === null) return throwError(() => errorDeDescarga(-1));
  return http.get(url, { responseType: 'blob' }).pipe(catchError((e: { status?: number }) => throwError(() => (e instanceof ApiError ? errorDeDescarga(e.status) : errorDeDescarga(e?.status ?? 0)))));
}
