import { Injectable } from '@angular/core';
import { Observable, map, timer } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { ENTIDADES, estaVigente, practicasVigentesDeLaEntidad } from '../../core/demo';
import type { EntidadReceptora } from '../../core/demo';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import type { DetalleEntidad, FilaEntidad } from './entidad-receptora.model';

const aFila = (entidad: EntidadReceptora): FilaEntidad => ({
  entidad,
  vigente: estaVigente(entidad),
  practicasVigentes: practicasVigentesDeLaEntidad(entidad.nombre).length,
});

/** Mock en memoria sobre los datos de demostración del catálogo. */
@Injectable()
export class EntidadReceptoraMock extends EntidadReceptoraApi {
  /** Espera simulada por defecto; los tests la ponen en 0 para no esperar. */
  static demoraPorDefecto = 400;
  demoraMs = EntidadReceptoraMock.demoraPorDefecto;

  entidades(): Observable<FilaEntidad[]> {
    return this.responder(() => ENTIDADES.map(aFila));
  }

  entidad(id: number): Observable<DetalleEntidad> {
    return this.responder(() => {
      const entidad = ENTIDADES.find((e) => e.id === id);
      if (!entidad) throw new ApiError(404, 'no_encontrado', 'No encontrado.');
      return { fila: aFila(entidad), practicas: practicasVigentesDeLaEntidad(entidad.nombre) };
    });
  }

  private responder<T>(obtener: () => T): Observable<T> {
    return timer(this.demoraMs).pipe(map(obtener));
  }
}
