import { Observable } from 'rxjs';
import type { DetalleEntidad, FilaEntidad } from './entidad-receptora.model';

/**
 * Contrato de datos de «Entidad receptora · Rectorado/Decanato»; se usa como token de inyección.
 * El rol solo consulta: no hay operaciones que modifiquen datos. Los errores llegan como `ApiError`.
 */
export abstract class EntidadReceptoraApi {
  /** El catálogo de entidades con instrumento, vigencia y prácticas vigentes. */
  abstract entidades(): Observable<FilaEntidad[]>;
  /** El detalle de una entidad (404 si no existe). */
  abstract entidad(id: number): Observable<DetalleEntidad>;
}
