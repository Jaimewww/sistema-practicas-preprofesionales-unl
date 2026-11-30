import { Observable } from 'rxjs';
import type { FilaGeneral } from './analista.model';

/**
 * Contrato de datos del rol analista (DVS); se usa como token de inyección.
 * Hoy lo implementa `AnalistaMock`. Rol de solo consulta: no hay operaciones que modifiquen datos.
 */
export abstract class AnalistaApi {
  /** Consolidado de componentes cerrados entre todas las carreras. */
  abstract consolidado(): Observable<FilaGeneral[]>;
}
