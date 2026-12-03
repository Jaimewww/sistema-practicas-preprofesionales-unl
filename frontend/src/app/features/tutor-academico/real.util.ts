import type { TipoInsignia } from '../../shared/ui';

export const RUTA_PENDIENTES = '/tutor-academico/pendientes';
export const RUTA_EVALUACION = '/tutor-academico/evaluacion';

export const INSIGNIA_ESTADO: Record<string, { tipo: TipoInsignia; texto: string }> = {
  en_revision: { tipo: 'warn', texto: 'En revisión' },
  validado: { tipo: 'ok', texto: 'Validado' },
  devuelto: { tipo: 'bad', texto: 'Devuelto con observación' },
};

export const insigniaEstado = (estado: string): { tipo: TipoInsignia; texto: string } => INSIGNIA_ESTADO[estado] ?? { tipo: 'info', texto: estado };

/** Aviso de éxito que la revisión entrega a la cola por el `state` de la navegación. */
export interface AvisoRevision {
  titulo: string;
  texto: string;
}

/** Id entero positivo de un parámetro de consulta; `null` si falta o no es válido. */
export function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}

/** `?r=informe-12` o `?r=12` → 12. */
export function idDeInforme(valor: string | null): number | null {
  return idDeParam(valor === null ? null : valor.replace(/^informe-/, ''));
}
