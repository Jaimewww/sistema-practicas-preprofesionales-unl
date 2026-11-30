import type { TipoInsignia } from '../../shared/ui';

export const RUTA_POR_CONFIRMAR = '/tutor-entidad/reportes-por-confirmar';
export const RUTA_PRACTICANTES = '/tutor-entidad/practicantes';

const INSIGNIA_REPORTE: Record<string, { tipo: TipoInsignia; texto: string }> = {
  en_revision: { tipo: 'warn', texto: 'En revisión' },
  validado: { tipo: 'ok', texto: 'Validado' },
  devuelto: { tipo: 'bad', texto: 'Devuelto con observación' },
};

export const insigniaReporte = (estado: string): { tipo: TipoInsignia; texto: string } => INSIGNIA_REPORTE[estado] ?? { tipo: 'info', texto: estado };

/** Etiquetas de `Practica.Tipo` y `Practica.Subtipo` (backend/apps/practicas/models.py). */
const ETIQUETA_TIPO: Record<string, string> = { laboral: 'Laboral', comunitaria: 'Comunitaria' };
const ETIQUETA_SUBTIPO: Record<string, string> = {
  practica: 'Práctica',
  pasantia: 'Pasantía',
  ayudantia_docencia: 'Ayudantía de docencia',
  ayudantia_investigacion: 'Ayudantía de investigación',
};

/** «Laboral · Ayudantía de docencia»; un valor que el modelo no conoce se muestra tal cual. */
export const etiquetaTipoPractica = (tipo: string, subtipo: string): string =>
  [ETIQUETA_TIPO[tipo] ?? tipo, subtipo ? (ETIQUETA_SUBTIPO[subtipo] ?? subtipo) : ''].filter(Boolean).join(' · ');

/** Estados de `Practica.Estado` (backend/apps/practicas/models.py). */
const INSIGNIA_PRACTICA: Record<string, { tipo: TipoInsignia; texto: string }> = {
  asignada: { tipo: 'info', texto: 'Asignada' },
  en_curso: { tipo: 'info', texto: 'En curso' },
  en_revision_final: { tipo: 'warn', texto: 'En revisión final' },
  cerrada: { tipo: 'ok', texto: 'Cerrada' },
  suspendida: { tipo: 'warn', texto: 'Suspendida' },
  cancelada: { tipo: 'bad', texto: 'Cancelada' },
};

export const insigniaPractica = (estado: string): { tipo: TipoInsignia; texto: string } => INSIGNIA_PRACTICA[estado] ?? { tipo: 'info', texto: estado };

/** Aviso que la confirmación entrega a la lista por el `state` de la navegación. */
export interface AvisoConfirmacion {
  titulo: string;
  texto: string;
}

/** Id entero positivo de un parámetro de consulta; `null` si falta o no es válido. */
export function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}
