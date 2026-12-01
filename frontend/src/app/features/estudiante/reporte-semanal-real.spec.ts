/// <reference types="vitest/globals" />
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { adjuntar, boton, montarReal, pdf, REPORTE_REAL } from './pruebas';
import { ReporteSemanalReal } from './reporte-semanal-real';
import type { ReporteEstudiante } from './reportes-estudiante.http';

/** E5 real: detalle del reporte, descarga autenticada de evidencias y reenvío de uno devuelto. */
describe('ReporteSemanalReal', () => {
  const base = (reporte: ReporteEstudiante = REPORTE_REAL) => ({
    reporte: vi.fn().mockReturnValue(of(reporte)),
    descargarEvidencia: vi.fn(),
    reenviar: vi.fn().mockReturnValue(of({ id: 9, practica_id: 2, semana: 3, horas_reportadas: 20, estado: 'en_revision' })),
  });
  const montar = (api: Record<string, unknown>) => montarReal(ReporteSemanalReal, { p: '2', r: '9' }, api);
  const archivos = (el: HTMLElement) => [...el.querySelectorAll('button.vinculo')] as HTMLButtonElement[];
  const reenviar = (el: HTMLElement) => boton(el, 'Reenviar a revisión')!.click();

  afterEach(() => vi.restoreAllMocks());

  it('muestra actividades, estado, la observación y las evidencias por versión, la más nueva primero', () => {
    const api = base();
    const { el } = montar(api);
    expect(api.reporte).toHaveBeenCalledWith(9);
    expect(el.textContent).toContain('Semana 3');
    expect(el.textContent).toContain('20 h');
    expect(el.textContent).toContain('Levantamiento de requisitos');
    expect(el.textContent).toContain('Devuelto con observación');
    expect(el.textContent).toContain('Falta la firma del tutor');
    const versiones = [...el.querySelectorAll('.version')] as HTMLElement[];
    expect(versiones.map((v) => v.querySelector('h4')?.textContent?.trim())).toEqual(['Versión 2 · actual', 'Versión 1']);
    expect(versiones[0].textContent).toContain('v2.pdf');
    expect(versiones[1].textContent).toContain('v1.pdf');
    expect([...el.querySelectorAll('a')].some((a) => a.getAttribute('href')?.startsWith('/api'))).toBe(false);
    expect(el.textContent).toContain('Pendiente de confirmación de la entidad');
  });

  it('muestra la confirmación del tutor de la entidad con su fecha', () => {
    const { el } = montar(base({ ...REPORTE_REAL, confirmacion: { tutor_entidad_id: 8, fecha: '2026-11-22T08:00:00Z' } }));
    expect(el.textContent).toContain('Confirmado por la entidad el 22/11/2026');
    expect(el.textContent).not.toContain('Pendiente de confirmación');
  });

  it('descarga la evidencia como blob por la ruta exacta del contrato', () => {
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    const api = { ...base(), descargarEvidencia: vi.fn().mockReturnValue(of(blob)) };
    const crear = vi.fn().mockReturnValue('blob:x');
    const revocar = vi.fn();
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar });
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { f, el } = montar(api);
    vi.useFakeTimers();
    try {
      archivos(el)[0].click();
      f.detectChanges();
      expect(api.descargarEvidencia).toHaveBeenCalledWith('/api/v1/reportes/9/evidencias/6/');
      expect(api.descargarEvidencia.mock.calls[0][0]).not.toContain('/archivo/');
      expect(crear).toHaveBeenCalledWith(blob);
      expect(clic).toHaveBeenCalled();
      // Revocar en el mismo tick puede cortar la descarga en algunos navegadores.
      expect(revocar).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revocar).toHaveBeenCalledWith('blob:x');
    } finally {
      vi.useRealTimers();
    }
  });

  it('un error de descarga se muestra junto a esa evidencia', () => {
    const api = {
      ...base(),
      descargarEvidencia: vi.fn().mockReturnValue(throwError(() => new ApiError(404, 'no_encontrado', 'El archivo ya no está disponible.'))),
    };
    const { f, el } = montar(api);
    archivos(el)[1].click();
    f.detectChanges();
    const items = [...el.querySelectorAll('.archivos li')] as HTMLElement[];
    expect(items[1].querySelector('[role="alert"]')?.textContent).toContain('El archivo ya no está disponible.');
    expect(items[0].querySelector('[role="alert"]')).toBeNull();
    expect(archivos(el)[1].disabled).toBe(false);
  });

  it('el reenvío solo se ofrece cuando el reporte está devuelto', () => {
    const { el } = montar(base({ ...REPORTE_REAL, estado: 'en_revision', devolucion: null }));
    expect(boton(el, 'Reenviar a revisión')).toBeUndefined();
    expect(el.querySelector('input[type="file"]')).toBeNull();
  });

  it('reenvía con los PDF corregidos y vuelve a pedir el detalle', () => {
    const api = base();
    const { f, el } = montar(api);
    const nuevo = pdf('corregido.pdf');
    adjuntar(el.querySelector('input[type="file"]') as HTMLInputElement, [nuevo]);
    reenviar(el);
    f.detectChanges();
    expect(api.reenviar).toHaveBeenCalledWith(9, [nuevo]);
    expect(api.reporte).toHaveBeenCalledTimes(2);
  });

  it('si cambia ?r= en la misma ruta, carga el reporte nuevo sin arrastrar el estado anterior', () => {
    const api = base();
    const { f, el, navegar } = montar(api);
    reenviar(el);
    f.detectChanges();
    expect(el.textContent).toContain('Reporte reenviado');
    api.reporte.mockReturnValue(of({ ...REPORTE_REAL, id: 10, semana: 4, estado: 'devuelto' }));
    navegar({ p: '2', r: '10' });
    expect(api.reporte).toHaveBeenLastCalledWith(10);
    expect(el.textContent).toContain('Semana 4');
    expect(el.textContent).not.toContain('Reporte reenviado');
    reenviar(el);
    expect(api.reenviar).toHaveBeenLastCalledWith(10, []);
  });

  it('rechaza un archivo que no es PDF sin llamar al API', () => {
    const api = base();
    const { f, el } = montar(api);
    adjuntar(el.querySelector('input[type="file"]') as HTMLInputElement, [pdf('foto.png', 10, 'image/png')]);
    reenviar(el);
    f.detectChanges();
    expect(api.reenviar).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Solo se aceptan archivos PDF.');
  });

  it('un 409 del reenvío se muestra con su mensaje', () => {
    const conflicto = new ApiError(409, 'reporte_no_devuelto', 'Solo se puede reenviar un reporte devuelto.');
    const api = { ...base(), reenviar: vi.fn().mockReturnValue(throwError(() => conflicto)) };
    const { f, el } = montar(api);
    reenviar(el);
    f.detectChanges();
    expect(api.reenviar).toHaveBeenCalledWith(9, []);
    expect(el.textContent).toContain('Solo se puede reenviar un reporte devuelto.');
  });

  it('un 400 del reenvío muestra el error del campo', () => {
    const invalido = new ApiError(400, 'validacion', 'Datos inválidos.', { evidencias: ['El archivo supera 5 MB.'] });
    const api = { ...base(), reenviar: vi.fn().mockReturnValue(throwError(() => invalido)) };
    const { f, el } = montar(api);
    reenviar(el);
    f.detectChanges();
    expect(el.textContent).toContain('El archivo supera 5 MB.');
  });
});
