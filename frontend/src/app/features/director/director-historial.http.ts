import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';

/** Adaptador del historial real de Dirección: nunca cae al demo ni fabrica eventos. */
@Injectable()
export class DirectorHistorialHttp {
  private readonly api = inject(ApiClient);

  /** GET /practicas/{practicaId}/historial/: eventos persistidos, en orden de inserción. */
  listar(practicaId: number): Observable<HistorialEvento[]> {
    return this.api.get<HistorialEvento[]>(`/practicas/${practicaId}/historial/`);
  }
}

/** Evento público del endpoint RF-10; se conserva el DTO del backend. */
export interface HistorialEvento {
  estado_anterior: string | null;
  estado_anterior_display: string;
  estado_nuevo: string;
  estado_nuevo_display: string;
  autor: string;
  fecha: string;
  motivo: string;
}
