import { ESTADO_PRACTICA } from '../../core/demo';
import type { EstadoPractica } from '../../core/demo';
import type { TipoInsignia } from '../../shared/ui';
import type { Practica } from '../practicas/practica.model';

/**
 * Textos de la tarjeta de práctica del API (`PracticaCardSerializer` y la ficha ampliada de
 * `?vista=estudiante`). Las claves son las `TextChoices` de `backend/apps/practicas/models.py`;
 * un valor desconocido se muestra tal cual en vez de inventar otro.
 */
const TIPO: Record<string, string> = { laboral: 'Práctica laboral', comunitaria: 'Práctica comunitaria' };
const SUBTIPO: Record<string, string> = {
  practica: 'Práctica',
  pasantia: 'Pasantía',
  ayudantia_docencia: 'Ayudantía de docencia',
  ayudantia_investigacion: 'Ayudantía de investigación',
};

/** «Práctica laboral · Pasantía»; la comunitaria no tiene subtipo. */
export function textoTipoReal(p: Pick<Practica, 'tipo' | 'subtipo'>): string {
  const tipo = TIPO[p.tipo] ?? p.tipo;
  return p.subtipo ? `${tipo} · ${SUBTIPO[p.subtipo] ?? p.subtipo}` : tipo;
}

export const textoEstadoReal = (estado: string): string => ESTADO_PRACTICA[estado as EstadoPractica] ?? estado;

export function insigniaEstadoReal(estado: string): TipoInsignia {
  switch (estado) {
    case 'cerrada':
      return 'ok';
    case 'cancelada':
      return 'bad';
    case 'asignada':
    case 'suspendida':
      return 'warn';
    default:
      return 'info';
  }
}

/** `?p=` como id positivo; `null` cuando falta: en modo real no se inventa la práctica 1 del demo. */
export function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}
