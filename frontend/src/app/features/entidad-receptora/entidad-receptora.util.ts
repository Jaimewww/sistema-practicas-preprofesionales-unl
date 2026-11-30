import { inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, distinctUntilChanged, map, Observable, of, startWith, switchMap } from 'rxjs';
import { ESTADO_PRACTICA, INSTRUMENTOS, formatoFecha, HOY } from '../../core/demo';
import type { EntidadReceptora, EstadoPractica, Practica, Subtipo } from '../../core/demo';
import { estadoDeError } from '../../core/errores';
import { cargando, exito, vacio, type EstadoUi } from '../../core/estado-ui';
import type { TipoInsignia } from '../../shared/ui';
import type { DetalleEntidad } from './entidad-receptora.model';

/** Entidad que se muestra cuando la URL no trae `?e=` (la de Soluciones Informáticas, como en el prototipo). */
export const ENTIDAD_POR_DEFECTO = 3;

/** Convierte un flujo de la API en el flujo de `EstadoUi` que pintan las pantallas. */
export function aEstado<T>(origen: Observable<T>, esVacio: (datos: T) => boolean = () => false): Observable<EstadoUi<T>> {
  return origen.pipe(
    map((datos) => (esVacio(datos) ? vacio<T>() : exito(datos))),
    catchError((e: unknown) => of(estadoDeError<T>(e))),
    startWith(cargando<T>()),
  );
}

/** Id de `?e=`; sin parámetro o inválido, la entidad por defecto. */
export function idEntidad(valor: string | null): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : ENTIDAD_POR_DEFECTO;
}

/** Carga la entidad de `?e=` y vuelve a cargarla si cambia. */
export function estadoPorEntidad(cargar: (id: number) => Observable<DetalleEntidad>): Signal<EstadoUi<DetalleEntidad>> {
  const ruta = inject(ActivatedRoute);
  const flujo = ruta.queryParamMap.pipe(
    map((q) => idEntidad(q.get('e'))),
    distinctUntilChanged(),
    switchMap((id) => aEstado(cargar(id))),
  );
  return toSignal(flujo, { initialValue: cargando<DetalleEntidad>() });
}

export const textoInstrumento = (e: EntidadReceptora): string => INSTRUMENTOS[e.instrumento];
/** `Convenio CONV-2025-014`. */
export const instrumentoConReferencia = (e: EntidadReceptora): string => `${textoInstrumento(e)} ${e.referencia}`;
export const textoVigencia = (vigente: boolean): string => (vigente ? 'Vigente' : 'Vencido');
export const tipoVigencia = (vigente: boolean): TipoInsignia => (vigente ? 'ok' : 'bad');
export const fechaCorta = (f: string): string => formatoFecha(f);
export const HOY_TEXTO = formatoFecha(HOY);

export const textoEstadoPractica = (estado: EstadoPractica): string => ESTADO_PRACTICA[estado];
export const tipoEstadoPractica = (estado: EstadoPractica): TipoInsignia => (estado === 'en_revision_final' || estado === 'suspendida' ? 'warn' : 'info');

const SUBTIPOS: Record<Subtipo, string> = { '': '', ayudantia_docencia: 'Ayudantía de docencia', ayudantia_investigacion: 'Ayudantía de investigación', pasantia: 'Pasantía' };
/** `Laboral: Pasantía` o `Comunitaria`. */
export function textoPractica(p: Pick<Practica, 'tipo' | 'subtipo'>): string {
  const tipo = p.tipo === 'laboral' ? 'Laboral' : 'Comunitaria';
  return SUBTIPOS[p.subtipo] ? `${tipo}: ${SUBTIPOS[p.subtipo]}` : tipo;
}

/** `1 práctica vigente` / `16 prácticas vigentes`. */
export const textoCantidadPracticas = (n: number): string => `${n} ${n === 1 ? 'práctica vigente' : 'prácticas vigentes'}`;

/** Nombre corto para enlaces: sin la carrera (` - …`) ni la forma societaria (`Cía. Ltda.`). */
export const nombreCorto = (nombre: string): string => nombre.split(' - ')[0].replace(/\s+Cía\. Ltda\.$/, '');
