import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import type { Practica } from '../practicas/practica.model';

/** `{id, nombre}` de la entidad o de un tutor. */
export interface Referencia {
  id: number;
  nombre: string;
}

/** Período guardado de la práctica, con sus fechas inclusivas (`AAAA-MM-DD`). */
export interface PeriodoPractica {
  id: number;
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
}

/**
 * Ficha ampliada del estudiante (`PracticaEstudianteSerializer`, #189): la tarjeta base más el
 * período, la entidad, el tutor académico vigente, el tutor de entidad y la fecha real de inicio.
 * Los opcionales llegan en `null` mientras el servidor no los tenga; no trae semana ni rezago.
 */
export interface PracticaEstudiante extends Practica {
  periodo: PeriodoPractica;
  entidad: Referencia | null;
  tutor_academico: Referencia | null;
  tutor_entidad: Referencia | null;
  fecha_inicio_real: string | null;
}

/**
 * Adaptador HTTP de la práctica que abre el estudiante: `GET /practicas/{id}/?vista=estudiante`
 * devuelve la ficha ampliada. Sin el parámetro el API responde la tarjeta base de seis campos.
 */
@Injectable()
export class PracticaEstudianteHttp {
  private readonly api = inject(ApiClient);

  practica(id: number): Observable<PracticaEstudiante> {
    return this.api.get<PracticaEstudiante>(`/practicas/${id}/?vista=estudiante`);
  }
}
