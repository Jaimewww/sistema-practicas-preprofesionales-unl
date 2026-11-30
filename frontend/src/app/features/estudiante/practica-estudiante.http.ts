import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { Practica } from '../practicas/practica.model';

/**
 * Adaptador HTTP de la práctica que abre el estudiante: `GET /practicas/{id}/` devuelve la
 * tarjeta (`PracticaCardSerializer`: tipo, subtipo, estado y horas requeridas). Solo habla con
 * el API real; la ficha ampliada (entidad, periodo, tutores) todavía no existe en el backend.
 */
@Injectable()
export class PracticaEstudianteHttp {
  private readonly api = inject(ApiClient);

  practica(id: number): Observable<Practica> {
    return this.api.get<Practica>(`/practicas/${id}/`);
  }
}
