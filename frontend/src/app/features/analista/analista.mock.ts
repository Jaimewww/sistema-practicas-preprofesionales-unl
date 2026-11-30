import { Injectable } from '@angular/core';
import { map, Observable, timer } from 'rxjs';
import { avanceDe, fechaCierre, PERIODO, PERIODO_ANTERIOR, PRACTICAS_CARRERA } from '../../core/demo';
import { AnalistaApi } from './analista.api';
import type { FilaGeneral } from './analista.model';

/**
 * Filas de las otras dos carreras: `core/demo` solo trae la de Computación, así que se fijan aquí
 * (deterministas, como en el prototipo) para que la comparación entre carreras tenga sentido.
 */
export const FILAS_OTRAS_CARRERAS: readonly FilaGeneral[] = [
  { estudiante: 'ESPINOZA ESTRELLA ANA LUCÍA', carrera: 'Electrónica', periodo: PERIODO, componente: 'comunitaria', horasValidadas: 96, horasRequeridas: 96, resultado: 'aprobada', cierre: '2026-06-04' },
  { estudiante: 'ESPINOZA ESTRELLA ANA LUCÍA', carrera: 'Agroforestal', periodo: PERIODO_ANTERIOR, componente: 'comunitaria', horasValidadas: 96, horasRequeridas: 96, resultado: 'aprobada', cierre: '2026-06-04' },
  { estudiante: 'LOAIZA JUMBO ANA LUCÍA', carrera: 'Electrónica', periodo: PERIODO, componente: 'comunitaria', horasValidadas: 96, horasRequeridas: 96, resultado: 'no_aprobada', cierre: '2026-06-04' },
  { estudiante: 'LOAIZA JUMBO ANA LUCÍA', carrera: 'Agroforestal', periodo: PERIODO_ANTERIOR, componente: 'comunitaria', horasValidadas: 96, horasRequeridas: 96, resultado: 'no_aprobada', cierre: '2026-06-04' },
];

/** Mock en memoria: las prácticas cerradas de Computación (`core/demo`) más las de las otras carreras. */
@Injectable()
export class AnalistaMock extends AnalistaApi {
  /** Espera simulada por defecto; los tests la ponen en 0 para no esperar. */
  static demoraPorDefecto = 400;
  demoraMs = AnalistaMock.demoraPorDefecto;

  consolidado(): Observable<FilaGeneral[]> {
    return timer(this.demoraMs).pipe(
      map(() => {
        const computacion = PRACTICAS_CARRERA.filter((p) => p.estado === 'cerrada').map(
          (p): FilaGeneral => ({
            estudiante: p.estudiante,
            carrera: 'Computación',
            periodo: p.periodo,
            componente: p.tipo,
            horasValidadas: avanceDe(p).validadas,
            horasRequeridas: p.horasRequeridas,
            resultado: p.resultado,
            cierre: fechaCierre(p) ?? '',
          }),
        );
        return [...computacion, ...FILAS_OTRAS_CARRERAS].sort(
          (a, b) => a.estudiante.localeCompare(b.estudiante, 'es') || a.carrera.localeCompare(b.carrera, 'es') || a.componente.localeCompare(b.componente),
        );
      }),
    );
  }
}
