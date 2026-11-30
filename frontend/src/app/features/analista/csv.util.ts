import type { FilaGeneral } from './analista.model';
import { textoComponente, textoResultado } from './analista.util';

export const ENCABEZADO_CSV = ['estudiante', 'carrera', 'periodo', 'componente', 'horas_validadas', 'horas_requeridas', 'resultado', 'fecha_cierre'] as const;

/** Entrecomilla lo que lleva coma, comillas, punto y coma o salto de línea. */
const celda = (valor: string | number): string => {
  const texto = String(valor);
  return /[",;\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};

/** Cuerpo del CSV (sin BOM): encabezado y una línea por fila, fechas ISO 8601. */
export const cuerpoCsv = (filas: readonly FilaGeneral[]): string =>
  [ENCABEZADO_CSV.join(','), ...filas.map((f) => [f.estudiante, f.carrera, f.periodo, textoComponente(f), f.horasValidadas, f.horasRequeridas, textoResultado(f), f.cierre].map(celda).join(','))].join('\r\n') + '\r\n';

/** CSV UTF-8 con BOM (para que Excel respete los acentos). */
export const construirCsv = (filas: readonly FilaGeneral[]): string => '\ufeff' + cuerpoCsv(filas);

/** Descarga el CSV con un enlace temporal sobre un `Blob`. */
export function descargarCsv(nombre: string, contenido: string): void {
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
