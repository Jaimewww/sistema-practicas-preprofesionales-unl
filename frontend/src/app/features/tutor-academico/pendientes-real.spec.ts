/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { PendientesReal } from './pendientes-real';
import { TutorAcademicoHttp, type PendienteReal } from './tutor-academico.http';

const LISTA: PendienteReal[] = [
  { tipo: 'informe', clave: 'informe-4', id: 4, practica_id: 2, version: 3, estado: 'en_revision' },
  { tipo: 'reporte', id: 9, practica_id: 3, semana: 5, horas_reportadas: 20, estado: 'en_revision' },
];

function montar(pendientes: () => unknown) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: TutorAcademicoHttp, useValue: { pendientes } }] });
  const f = TestBed.createComponent(PendientesReal);
  f.detectChanges();
  return f;
}
const texto = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

describe('PendientesReal', () => {
  it('muestra cargando mientras espera', () => {
    const f = montar(() => new Subject());
    expect(texto(f)).toContain('Cargando…');
  });

  it('muestra el vacío', () => {
    const f = montar(() => of([]));
    f.detectChanges();
    expect(texto(f)).toContain('Sin pendientes de revisión');
  });

  it('muestra el error y reintenta', () => {
    const pendientes = vi.fn().mockReturnValueOnce(throwError(() => new ApiError(0, 'sin_conexion', 'No hay conexión con el servidor.'))).mockReturnValue(of(LISTA));
    const f = montar(pendientes);
    f.detectChanges();
    expect(texto(f)).toContain('No hay conexión con el servidor.');
    const boton = [...f.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('Reintentar')) as HTMLButtonElement;
    boton.click();
    f.detectChanges();
    expect(pendientes).toHaveBeenCalledTimes(2);
    expect(texto(f)).toContain('Práctica n.º 2');
  });

  it('lista las filas con tipo, práctica, detalle y estado, sin datos inventados', () => {
    const f = montar(() => of(LISTA));
    f.detectChanges();
    const filas = [...f.nativeElement.querySelectorAll('tbody tr')] as HTMLElement[];
    expect(filas.length).toBe(2);
    expect(filas[0].textContent).toContain('Informe final');
    expect(filas[0].textContent).toContain('Práctica n.º 2');
    expect(filas[0].textContent).toContain('Versión 3');
    expect(filas[1].textContent).toContain('Reporte semanal');
    expect(filas[1].textContent).toContain('Semana 5 · 20 h');
    expect(filas[1].textContent).toContain('En revisión');
    expect(texto(f)).not.toContain('Fuera de plazo');
    expect(texto(f)).not.toContain('Estados de ejemplo');
  });

  it('cada «Revisar» apunta a su pantalla con los parámetros correctos', () => {
    const f = montar(() => of(LISTA));
    f.detectChanges();
    const enlaces = [...f.nativeElement.querySelectorAll('a.vinculo')] as HTMLAnchorElement[];
    expect(enlaces[0].getAttribute('href')).toBe('/tutor-academico/revisar/informe?r=informe-4&p=2');
    expect(enlaces[1].getAttribute('href')).toBe('/tutor-academico/revisar/reporte?r=9');
  });

  it('ofrece acceso directo a Evaluación final desde el flujo real', () => {
    const f = montar(() => of([]));
    f.detectChanges();
    const enlace = f.nativeElement.querySelector('a[href="/tutor-academico/evaluacion"]') as HTMLAnchorElement | null;
    expect(enlace).not.toBeNull();
    expect(enlace?.textContent).toContain('Evaluación final');
  });
});
