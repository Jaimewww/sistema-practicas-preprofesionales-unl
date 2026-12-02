/// <reference types="vitest/globals" />
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import type { HorasPractica } from '../reportes/reporte.model';
import { PracticaResumenReal } from './practica-resumen-real';
import { montarReal, REPORTE_REAL } from './pruebas';

const HORAS: HorasPractica = { horas_validadas: 40, horas_en_revision: 20, horas_requeridas: 240, horas_faltantes: 200, semana_en_revision: true };

/**
 * Resumen real de «Mi práctica»: horas de `GET /practicas/{id}/horas/` y reportes devueltos de
 * `GET /practicas/{id}/reportes/`. La semana actual y el rezago no están en el contrato.
 */
describe('PracticaResumenReal', () => {
  const api = (reportes = of([REPORTE_REAL]), horas: Observable<HorasPractica> = of(HORAS)) => ({
    reportes: vi.fn().mockReturnValue(reportes),
    horas: vi.fn().mockReturnValue(horas),
  });

  it('muestra las horas del API y los reportes devueltos con su enlace para corregir', () => {
    const validado = { ...REPORTE_REAL, id: 10, semana: 4, estado: 'validado' as const, devolucion: null };
    const http = api(of([REPORTE_REAL, validado]));
    const { el } = montarReal(PracticaResumenReal, { p: '2' }, http);
    expect(http.horas).toHaveBeenCalledWith(2);
    expect(http.reportes).toHaveBeenCalledWith(2);
    const kpis = el.querySelector('app-kpi-grid')!.textContent!;
    for (const cifra of ['40 h', '20 h', '240 h', '200 h']) expect(kpis).toContain(cifra);
    expect(el.querySelector('app-barra-horas')).not.toBeNull();
    const pendientes = [...el.querySelectorAll('.pendientes li')] as HTMLElement[];
    expect(pendientes.length).toBe(1);
    expect(pendientes[0].textContent).toContain('Semana 3');
    expect(pendientes[0].textContent).toContain(REPORTE_REAL.devolucion!.observacion);
    expect(pendientes[0].querySelector('a')?.getAttribute('href')).toBe('/estudiante/reporte?p=2&r=9');
  });

  it('declara como no disponible solo la semana actual y el rezago, que el API no ofrece', () => {
    const { el } = montarReal(PracticaResumenReal, { p: '2' }, api());
    expect(el.querySelector('app-aviso')?.textContent).toContain('semana actual');
    expect(el.querySelector('app-aviso')?.textContent).toContain('rezago');
  });

  it('sin reportes devueltos lo dice y ofrece registrar un reporte con ?p=', () => {
    const { el } = montarReal(PracticaResumenReal, { p: '2' }, api(of([])));
    expect(el.querySelector('.pendientes')).toBeNull();
    expect(el.textContent).toContain('Todo al día');
    expect(el.querySelector('a.boton')?.getAttribute('href')).toBe('/estudiante/reportes/nuevo?p=2');
  });

  it('un error del API se muestra sin inventar horas', () => {
    const { el } = montarReal(PracticaResumenReal, { p: '2' }, api(of([]), throwError(() => new ApiError(404, 'no_encontrado', 'No encontrado.'))));
    expect(el.textContent).toContain('No encontrado.');
    expect(el.querySelector('app-kpi-grid')).toBeNull();
  });

  it('si cambia ?p= pide las horas de la práctica nueva', () => {
    const http = api();
    const { navegar } = montarReal(PracticaResumenReal, { p: '2' }, http);
    navegar({ p: '5' });
    expect(http.horas).toHaveBeenLastCalledWith(5);
    expect(http.reportes).toHaveBeenLastCalledWith(5);
  });
});
