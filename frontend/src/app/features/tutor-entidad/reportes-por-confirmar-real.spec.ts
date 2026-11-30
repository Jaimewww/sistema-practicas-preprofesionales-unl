/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { textoLegible } from './pruebas';
import { ReportesPorConfirmarReal } from './reportes-por-confirmar-real';
import { TutorEntidadHttp, type ReporteEntidad } from './tutor-entidad.http';

const R = (id: number, semana: number, confirmada: boolean): ReporteEntidad => ({
  id, semana, horas_reportadas: 10, estado: 'en_revision', fecha_registro: '2026-05-01', devolucion: null, actividades: '', version: 1,
  evidencias: [], devoluciones: [], confirmacion: confirmada ? { tutor_entidad_id: 5, fecha: '2026-05-02T10:00:00Z' } : null,
});
const PRACTICAS = [{ id: 3 }, { id: 4 }];

function montar(api: Record<string, unknown>, consulta: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: TutorEntidadHttp, useValue: api }, { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } } }],
  });
  const f = TestBed.createComponent(ReportesPorConfirmarReal);
  f.detectChanges();
  return f;
}
const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;

describe('ReportesPorConfirmarReal', () => {
  it('muestra cargando', () => {
    expect(textoLegible(el(montar({ practicas: () => new Subject() })))).toContain('Cargando…');
  });

  it('compone la lista: 1 llamada a prácticas + N a reportes, solo los sin confirmar', () => {
    const practicas = vi.fn().mockReturnValue(of(PRACTICAS));
    const reportesDePractica = vi.fn((id: number) => of(id === 3 ? [R(1, 1, true), R(2, 2, false)] : [R(7, 5, false)]));
    const f = montar({ practicas, reportesDePractica });
    expect(practicas).toHaveBeenCalledTimes(1);
    expect(reportesDePractica.mock.calls.map((c) => c[0])).toEqual([3, 4]);
    const filas = [...el(f).querySelectorAll('tbody tr')] as HTMLElement[];
    expect(filas.length).toBe(2);
    expect(textoLegible(filas[0])).toContain('Práctica n.º 3');
    expect(textoLegible(filas[0])).toContain('Semana 2');
    expect(textoLegible(filas[0])).toContain('10 h');
    expect(textoLegible(filas[0])).toContain('En revisión');
    expect(textoLegible(filas[0])).toContain('01/05/2026');
    expect(textoLegible(filas[1])).toContain('Práctica n.º 4');
    expect([...el(f).querySelectorAll('a.vinculo')].map((a) => a.getAttribute('href'))).toEqual([
      '/tutor-entidad/confirmar-reporte?r=2&p=3',
      '/tutor-entidad/confirmar-reporte?r=7&p=4',
    ]);
    expect(textoLegible(el(f))).not.toContain('Ver sin reportes');
  });

  it('vacío cuando todo está confirmado', () => {
    const f = montar({ practicas: () => of(PRACTICAS), reportesDePractica: () => of([R(1, 1, true)]) });
    expect(textoLegible(el(f))).toContain('No tiene reportes por confirmar.');
  });

  it('vacío sin prácticas, sin pedir reportes', () => {
    const reportesDePractica = vi.fn();
    const f = montar({ practicas: () => of([]), reportesDePractica });
    expect(textoLegible(el(f))).toContain('No tiene reportes por confirmar.');
    expect(reportesDePractica).not.toHaveBeenCalled();
  });

  it('error en /practicas/ y Reintentar vuelve a pedir', () => {
    const practicas = vi.fn().mockReturnValueOnce(throwError(() => new ApiError(0, 'sin_conexion', 'Sin conexión.'))).mockReturnValue(of(PRACTICAS));
    const f = montar({ practicas, reportesDePractica: () => of([R(2, 2, false)]) });
    expect(textoLegible(el(f))).toContain('Sin conexión.');
    ([...el(f).querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement).click();
    f.detectChanges();
    expect(practicas).toHaveBeenCalledTimes(2);
    expect(textoLegible(el(f))).toContain('Semana 2');
  });

  it('si falla una de las N llamadas muestra el error y no una lista parcial', () => {
    const f = montar({
      practicas: () => of(PRACTICAS),
      reportesDePractica: (id: number) => (id === 4 ? throwError(() => new ApiError(500, 'error', 'x')) : of([R(2, 2, false)])),
    });
    const t = textoLegible(el(f));
    expect(t).toContain('Ocurrió un problema en el servidor.');
    expect(t).toContain('Reintentar');
    expect(el(f).querySelector('tbody')).toBeNull();
  });

  it('con ?p=<id> solo consulta esa práctica', () => {
    const practicas = vi.fn();
    const reportesDePractica = vi.fn(() => of([R(2, 2, false)]));
    const f = montar({ practicas, reportesDePractica }, { p: '3' });
    expect(practicas).not.toHaveBeenCalled();
    expect(reportesDePractica).toHaveBeenCalledWith(3);
    expect(textoLegible(el(f))).toContain('Práctica n.º 3');
  });
});
