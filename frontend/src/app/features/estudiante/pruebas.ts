import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import { EstudianteMock } from './estudiante.mock';
import { RUTAS_ESTUDIANTE } from './estudiante.routes';
import { ReportesEstudianteHttp, type ReporteEstudiante } from './reportes-estudiante.http';

/** Utilidades de las pruebas del rol (no se importa desde la aplicación). */

/** Monta las rutas reales del rol bajo `/estudiante`, con el mock sin espera. */
export async function abrir(url: string): Promise<{ harness: RouterTestingHarness; vista: HTMLElement; esperar: () => Promise<void> }> {
  EstudianteMock.demoraPorDefecto = 0;
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'estudiante', children: RUTAS_ESTUDIANTE }])] });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const esperar = async () => {
    await new Promise((r) => setTimeout(r, 0)); // deja salir la respuesta del mock (timer)
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  await esperar();
  return { harness, vista: harness.fixture.nativeElement as HTMLElement, esperar };
}

export const textoDe = (vista: HTMLElement): string => (vista.textContent ?? '').replace(/\s+/g, ' ');

export type Fixture<T> = ComponentFixture<T>;

/** Monta una pantalla real de reportes con `ReportesEstudianteHttp` simulado y la consulta dada. */
export function montarReal<T>(componente: new () => T, consulta: Record<string, string>, api: Record<string, unknown>) {
  const params = new BehaviorSubject(convertToParamMap(consulta));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ReportesEstudianteHttp, useValue: api },
      { provide: ActivatedRoute, useValue: { snapshot: { get queryParamMap() { return params.value; } }, queryParamMap: params } },
    ],
  });
  const f = TestBed.createComponent(componente);
  f.detectChanges();
  /** Cambia la consulta en la misma ruta, sin recrear el componente (como el router). */
  const navegar = (nueva: Record<string, string>) => {
    params.next(convertToParamMap(nueva));
    f.detectChanges();
  };
  return { f, el: f.nativeElement as HTMLElement, navegar };
}

const evidencia = (id: number, version: number) => ({
  id,
  version,
  autor_id: 7,
  estado_revision: 'devuelto',
  nombre: `v${version}.pdf`,
  tamano_bytes: 2048,
  subida_en: '2026-11-20T10:00:00Z',
  descarga: `/api/v1/reportes/9/evidencias/${id}/`,
});

/** Reporte devuelto con evidencias en dos versiones, como lo devuelve `GET /reportes/{id}/`. */
export const REPORTE_REAL: ReporteEstudiante = {
  id: 9,
  semana: 3,
  horas_reportadas: 20,
  estado: 'devuelto',
  fecha_registro: '2026-11-20T10:00:00Z',
  devolucion: { observacion: 'Falta la firma del tutor', autor_id: 4, fecha: '2026-11-21T09:00:00Z' },
  actividades: 'Levantamiento de requisitos',
  version: 2,
  evidencias: [evidencia(5, 1), evidencia(6, 2)],
  devoluciones: [{ observacion: 'Falta la firma del tutor', autor_id: 4, fecha: '2026-11-21T09:00:00Z' }],
  confirmacion: null,
};

/** Archivo con el tamaño que se indique (sin reservar los bytes). */
export const pdf = (nombre: string, bytes = 10, type = 'application/pdf'): File => {
  const archivo = new File(['%PDF'], nombre, { type });
  Object.defineProperty(archivo, 'size', { value: bytes });
  return archivo;
};

/** Simula elegir archivos en un `<input type=file>`. */
export function adjuntar(input: HTMLInputElement, archivos: File[]): void {
  Object.defineProperty(input, 'files', { value: archivos, configurable: true });
  input.dispatchEvent(new Event('change'));
}

export const boton = (el: HTMLElement, texto: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto) as HTMLButtonElement | undefined;
