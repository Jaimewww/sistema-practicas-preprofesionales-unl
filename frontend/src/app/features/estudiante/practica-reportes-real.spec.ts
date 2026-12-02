/// <reference types="vitest/globals" />
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { PracticaReportesReal } from './practica-reportes-real';
import { montarReal, REPORTE_REAL } from './pruebas';

/** Pestaña real «Reportes semanales»: solo pinta lo que devuelve `ReportesEstudianteHttp`. */
describe('PracticaReportesReal', () => {
  const HORAS = { horas_validadas: 40, horas_en_revision: 20, horas_requeridas: 240, horas_faltantes: 200, semana_en_revision: true };

  it('lista los reportes de la práctica con semana, horas, estado y el resumen de horas', () => {
    const otro = { ...REPORTE_REAL, id: 10, semana: 4, horas_reportadas: 18, estado: 'validado' as const, devolucion: null };
    const api = { reportes: vi.fn().mockReturnValue(of([REPORTE_REAL, otro])), horas: vi.fn().mockReturnValue(of(HORAS)) };
    const { el } = montarReal(PracticaReportesReal, { p: '2' }, api);
    expect(api.reportes).toHaveBeenCalledWith(2);
    expect(api.horas).toHaveBeenCalledWith(2);
    const filas = [...el.querySelectorAll('.pendientes li')] as HTMLElement[];
    expect(filas.length).toBe(2);
    expect(filas[0].textContent).toContain('Semana 3');
    expect(filas[0].textContent).toContain('20 h');
    expect(filas[0].textContent).toContain('Devuelto');
    expect(filas[1].textContent).toContain('Semana 4');
    expect(filas[1].textContent).toContain('Validado');
    expect(filas[0].querySelector('a')?.getAttribute('href')).toBe('/estudiante/reporte?p=2&r=9');
    for (const cifra of ['40', '20', '240', '200']) expect(el.querySelector('app-kpi-grid')?.textContent).toContain(cifra);
  });

  it('sin reportes muestra el vacío y el enlace para registrar', () => {
    const api = { reportes: vi.fn().mockReturnValue(of([])), horas: vi.fn().mockReturnValue(of(HORAS)) };
    const { el } = montarReal(PracticaReportesReal, { p: '2' }, api);
    expect(el.textContent).toContain('Aún no hay reportes semanales');
    expect(el.querySelector('a[href="/estudiante/reportes/nuevo?p=2"]')).not.toBeNull();
  });

  it('un error del API se muestra sin inventar datos', () => {
    const api = {
      reportes: vi.fn().mockReturnValue(throwError(() => new ApiError(403, 'prohibido', 'No tiene acceso a esta práctica.'))),
      horas: vi.fn().mockReturnValue(of(HORAS)),
    };
    const { el } = montarReal(PracticaReportesReal, { p: '2' }, api);
    expect(el.textContent).toContain('No tiene acceso a esta práctica.');
    expect(el.querySelector('.pendientes')).toBeNull();
  });

  it('sin ?p= no pide nada y ofrece elegir la práctica', () => {
    const api = { reportes: vi.fn(), horas: vi.fn() };
    const { el } = montarReal(PracticaReportesReal, {}, api);
    expect(api.reportes).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Elegí una práctica');
  });
});
