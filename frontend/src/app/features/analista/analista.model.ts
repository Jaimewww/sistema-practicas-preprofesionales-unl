import type { ResultadoPractica, TipoPractica } from '../../core/demo';

export type NombreCarrera = 'Computación' | 'Electrónica' | 'Agroforestal';

/** Una fila del consolidado general: un componente cerrado de un estudiante en una carrera. */
export interface FilaGeneral {
  estudiante: string;
  carrera: NombreCarrera;
  periodo: string;
  componente: TipoPractica;
  horasValidadas: number;
  horasRequeridas: number;
  resultado: ResultadoPractica | '';
  /** Fecha ISO `AAAA-MM-DD` (vacía si no consta). */
  cierre: string;
}

/** Filtros del consolidado; los mismos se aplican a la exportación. Vacío = sin filtrar. */
export interface FiltroGeneral {
  periodo: string;
  componente: TipoPractica | '';
  horasMinimas: number;
}
