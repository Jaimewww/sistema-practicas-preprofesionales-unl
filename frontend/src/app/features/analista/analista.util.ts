import { catchError, map, Observable, of, startWith } from 'rxjs';
import { estadoDeError } from '../../core/errores';
import { cargando, exito, vacio, type EstadoUi } from '../../core/estado-ui';
import type { TipoInsignia } from '../../shared/ui';
import type { FiltroGeneral, FilaGeneral } from './analista.model';

/** Convierte un flujo de la API en el flujo de `EstadoUi` que pintan las pantallas. */
export function aEstado<T>(origen: Observable<T>, esVacio: (datos: T) => boolean = () => false): Observable<EstadoUi<T>> {
  return origen.pipe(
    map((datos) => (esVacio(datos) ? vacio<T>() : exito(datos))),
    catchError((e: unknown) => of(estadoDeError<T>(e))),
    startWith(cargando<T>()),
  );
}

export const FILTRO_INICIAL: FiltroGeneral = { periodo: '', componente: '', horasMinimas: 0 };

/** Aplica los filtros; es la misma función para la tabla, el conteo y el CSV. */
export const filtrar = (filas: readonly FilaGeneral[], f: FiltroGeneral): FilaGeneral[] =>
  filas.filter((x) => (!f.periodo || x.periodo === f.periodo) && (!f.componente || x.componente === f.componente) && x.horasValidadas >= (f.horasMinimas ?? 0));

export const textoComponente = (f: Pick<FilaGeneral, 'componente'>): string => (f.componente === 'laboral' ? 'Laboral' : 'Comunitaria');
export const textoResultado = (f: Pick<FilaGeneral, 'resultado'>): string => (f.resultado === 'aprobada' ? 'Aprobada' : f.resultado === 'no_aprobada' ? 'No aprobada' : 'Sin resultado');
export const tipoResultado = (f: Pick<FilaGeneral, 'resultado'>): TipoInsignia => (f.resultado === 'aprobada' ? 'ok' : f.resultado === 'no_aprobada' ? 'bad' : 'warn');

/** `1 componente cerrado` / `20 componentes cerrados`. */
export const conteoTexto = (n: number): string => `${n} componente${n === 1 ? '' : 's'} cerrado${n === 1 ? '' : 's'}`;

/** Resumen legible de los filtros aplicados (para mostrarlo junto a la exportación). */
export const resumenFiltros = (f: FiltroGeneral): string[] => [
  `Período: ${f.periodo || 'todos'}`,
  `Componente: ${f.componente ? (f.componente === 'laboral' ? 'Laboral' : 'Comunitaria') : 'todos'}`,
  `Horas validadas mínimas: ${f.horasMinimas} h`,
];
