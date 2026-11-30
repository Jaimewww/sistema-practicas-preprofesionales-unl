/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { RevisarInformeReal } from './revisar-informe-real';
import { RevisarReporteReal } from './revisar-reporte-real';
import { TutorAcademicoHttp } from './tutor-academico.http';

const REPORTE = { id: 9, semana: 5, horas_reportadas: 20, estado: 'en_revision', fecha_registro: '2026-05-01', devolucion: null, actividades: 'Taller de apoyo', version: 1, evidencias: [{ id: 1, nombre: 'foto.png', tamano_bytes: 2048, descarga: '/api/v1/ev/1/' }], devoluciones: [] };
const INFORME = { id: 4, version: 2, estado: 'en_revision', fecha: '2026-06-01', devolucion: null };

function montar<T>(componente: new () => T, consulta: Record<string, string>, api: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: TutorAcademicoHttp, useValue: api }, { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } } }],
  });
  const router = TestBed.inject(Router);
  const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const f = TestBed.createComponent(componente);
  f.detectChanges();
  return { f, navegar, el: f.nativeElement as HTMLElement };
}
const boton = (el: HTMLElement, t: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === t) as HTMLButtonElement;
function escribir(el: HTMLElement, texto: string) {
  const ta = el.querySelector('textarea')!;
  ta.value = texto;
  ta.dispatchEvent(new Event('input'));
}

describe('RevisarReporteReal', () => {
  const base = () => ({ reporte: vi.fn().mockReturnValue(of(REPORTE)), decidirReporte: vi.fn().mockReturnValue(of({})) });

  it('muestra el reporte real con evidencias', () => {
    const api = base();
    const { el } = montar(RevisarReporteReal, { r: '9' }, api);
    expect(api.reporte).toHaveBeenCalledWith(9);
    expect(el.textContent).toContain('Semana 5');
    expect(el.textContent).toContain('20 h');
    expect(el.textContent).toContain('Taller de apoyo');
    expect(el.querySelector('a[href="/api/v1/ev/1/"]')?.textContent).toContain('foto.png');
  });

  it('validar envía la decisión y vuelve a la cola con aviso', () => {
    const api = base();
    const { f, el, navegar } = montar(RevisarReporteReal, { r: '9' }, api);
    boton(el, 'Validar').click();
    f.detectChanges();
    expect(api.decidirReporte).toHaveBeenCalledWith(9, 'validar', '');
    expect(navegar).toHaveBeenCalledWith(['/tutor-academico/pendientes'], { state: { avisoRevision: expect.objectContaining({ titulo: 'Reporte validado.' }) } });
  });

  it('devolver sin observación muestra el error y no envía nada', () => {
    const api = base();
    const { f, el, navegar } = montar(RevisarReporteReal, { r: '9' }, api);
    boton(el, 'Devolver').click();
    f.detectChanges();
    expect(el.textContent).toContain('La devolución exige una observación');
    expect(api.decidirReporte).not.toHaveBeenCalled();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('devolver con observación la envía', () => {
    const api = base();
    const { f, el, navegar } = montar(RevisarReporteReal, { r: '9' }, api);
    escribir(el, 'Falta la evidencia');
    boton(el, 'Devolver').click();
    f.detectChanges();
    expect(api.decidirReporte).toHaveBeenCalledWith(9, 'devolver', 'Falta la evidencia');
    expect(navegar).toHaveBeenCalled();
  });

  it('un 409 muestra su mensaje y no navega', () => {
    const api = base();
    api.decidirReporte.mockReturnValue(throwError(() => new ApiError(409, 'reporte_no_en_revision', 'El reporte ya no está en revisión.')));
    const { f, el, navegar } = montar(RevisarReporteReal, { r: '9' }, api);
    boton(el, 'Validar').click();
    f.detectChanges();
    expect(el.textContent).toContain('El reporte ya no está en revisión.');
    expect(navegar).not.toHaveBeenCalled();
  });

  it('un 404 al cargar muestra el error', () => {
    const api = { reporte: vi.fn().mockReturnValue(throwError(() => new ApiError(404, 'no_encontrado', 'No encontramos ese reporte.'))) };
    const { el } = montar(RevisarReporteReal, { r: '9' }, api);
    expect(el.textContent).toContain('No encontramos ese reporte.');
    expect(el.querySelector('textarea')).toBeNull();
  });
});

describe('RevisarInformeReal', () => {
  const base = () => ({ informe: vi.fn().mockReturnValue(of(INFORME)), decidirInforme: vi.fn().mockReturnValue(of({})) });

  it('carga el informe por práctica y valida', () => {
    const api = base();
    const { f, el, navegar } = montar(RevisarInformeReal, { r: 'informe-4', p: '2' }, api);
    expect(api.informe).toHaveBeenCalledWith(2);
    expect(el.textContent).toContain('versión 2');
    boton(el, 'Validar').click();
    f.detectChanges();
    expect(api.decidirInforme).toHaveBeenCalledWith(4, 'validar', '');
    expect(navegar).toHaveBeenCalledWith(['/tutor-academico/pendientes'], { state: { avisoRevision: expect.objectContaining({ titulo: 'Informe final validado.' }) } });
  });

  it('devolver sin observación no envía; con observación sí', () => {
    const api = base();
    const { f, el } = montar(RevisarInformeReal, { r: '4', p: '2' }, api);
    boton(el, 'Devolver').click();
    f.detectChanges();
    expect(el.textContent).toContain('La devolución exige una observación');
    expect(api.decidirInforme).not.toHaveBeenCalled();
    escribir(el, 'Corregir portada');
    boton(el, 'Devolver').click();
    expect(api.decidirInforme).toHaveBeenCalledWith(4, 'devolver', 'Corregir portada');
  });

  it('404 es un estado vacío, no un fallo', () => {
    const api = { informe: vi.fn().mockReturnValue(throwError(() => new ApiError(404, 'no_encontrado', 'No existe.'))) };
    const { el } = montar(RevisarInformeReal, { r: 'informe-4', p: '2' }, api);
    expect(el.textContent).toContain('todavía no tiene informe final');
  });

  it('sin práctica no llama al API', () => {
    const api = base();
    const { el } = montar(RevisarInformeReal, { r: 'informe-4' }, api);
    expect(api.informe).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Falta la práctica');
  });
});
