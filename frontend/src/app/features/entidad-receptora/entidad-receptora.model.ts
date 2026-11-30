import type { EntidadReceptora, Practica } from '../../core/demo';

/** Una entidad del catálogo con su vigencia calculada al «hoy» de la demostración y sus prácticas vigentes. */
export interface FilaEntidad {
  entidad: EntidadReceptora;
  vigente: boolean;
  practicasVigentes: number;
}

/** Detalle de una entidad: su fila y las prácticas vigentes (asignadas, en curso, en revisión final o suspendidas). */
export interface DetalleEntidad {
  fila: FilaEntidad;
  practicas: Practica[];
}
