/// <reference types="vitest/globals" />
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { apiErrorInterceptor } from '../../core/api/api-error.interceptor';
import { authInterceptor } from '../../core/auth/auth.interceptor';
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
    expect(el.textContent).toContain('foto.png');
    expect(el.querySelector('a[href="/api/v1/ev/1/"]')).toBeNull();
    expect(el.querySelector('a[href]:not([routerLink])[href="/api/v1/ev/1/"]')).toBeNull();
  });

  describe('evidencias', () => {
    const EV = (id: number, version: number) => ({ id, version, nombre: `v${version}.pdf`, tamano_bytes: 2048, descarga: `/api/v1/reportes/9/evidencias/${id}/` });
    const CON_VERSIONES = { ...REPORTE, version: 2, evidencias: [EV(5, 1), EV(6, 2)] };
    const botonesArchivo = (el: HTMLElement) => [...el.querySelectorAll('button.vinculo')] as HTMLButtonElement[];

    afterEach(() => vi.restoreAllMocks());

    it('rotula la versión, marca la actual y lista primero la más nueva', () => {
      const api = { ...base(), reporte: vi.fn().mockReturnValue(of(CON_VERSIONES)) };
      const { el } = montar(RevisarReporteReal, { r: '9' }, api);
      const items = [...el.querySelectorAll('.archivos li')] as HTMLElement[];
      expect(items.length).toBe(2);
      expect(items[0].textContent).toContain('Versión 2');
      expect(items[0].textContent).toContain('Actual');
      expect(items[0].textContent).toContain('v2.pdf');
      expect(items[1].textContent).toContain('Versión 1');
      expect(items[1].textContent).not.toContain('Actual');
      expect([...el.querySelectorAll('a')].some((a) => a.getAttribute('href')?.startsWith('/api'))).toBe(false);
    });

    it('al hacer clic descarga el blob y lo guarda con un enlace temporal', () => {
      const blob = new Blob(['pdf'], { type: 'application/pdf' });
      const api = { ...base(), reporte: vi.fn().mockReturnValue(of(CON_VERSIONES)), descargarEvidencia: vi.fn().mockReturnValue(of(blob)) };
      const crear = vi.fn().mockReturnValue('blob:x');
      const revocar = vi.fn();
      Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar });
      const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      const { f, el } = montar(RevisarReporteReal, { r: '9' }, api);
      vi.useFakeTimers();
      try {
        botonesArchivo(el)[0].click();
        f.detectChanges();
        expect(api.descargarEvidencia).toHaveBeenCalledWith('/api/v1/reportes/9/evidencias/6/');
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

    it('un 403 muestra la alerta y deja el botón usable', () => {
      const api = {
        ...base(),
        reporte: vi.fn().mockReturnValue(of(CON_VERSIONES)),
        descargarEvidencia: vi.fn().mockReturnValue(throwError(() => new ApiError(403, 'prohibido', 'No tienes permiso para descargar este archivo.'))),
      };
      const { f, el } = montar(RevisarReporteReal, { r: '9' }, api);
      botonesArchivo(el)[0].click();
      f.detectChanges();
      expect(el.querySelector('[role="alert"]')?.textContent).toContain('No tienes permiso para descargar este archivo.');
      expect(botonesArchivo(el)[0].disabled).toBe(false);
      expect(botonesArchivo(el)[1].disabled).toBe(false);
    });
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

  describe('pendiente desactualizado', () => {
    const NUEVO = { ...INFORME, id: 7, version: 3 };
    it('si la cola refiere a una versión anterior avisa, deshabilita y no envía el POST', () => {
      const api = { informe: vi.fn().mockReturnValue(of(NUEVO)), decidirInforme: vi.fn() };
      const { f, el, navegar } = montar(RevisarInformeReal, { r: 'informe-4', p: '2' }, api);
      expect(el.textContent).toContain('El pendiente cambió: este informe ya tiene una versión más reciente que la de la cola. Vuelve a la cola para revisar la versión actual.');
      expect(el.textContent).toContain('informe 4');
      // El aviso va dentro de .grilla: sin span-12 ocupaba una sola columna y se veía aplastado.
      expect(el.querySelector('app-aviso.span-12')).not.toBeNull();
      expect(boton(el, 'Validar').disabled).toBe(true);
      expect(boton(el, 'Devolver').disabled).toBe(true);
      escribir(el, 'x');
      boton(el, 'Validar').click();
      boton(el, 'Devolver').click();
      f.detectChanges();
      expect(api.decidirInforme).not.toHaveBeenCalled();
      expect(navegar).not.toHaveBeenCalled();
    });
    it('con ids coincidentes decide con el id mostrado', () => {
      const api = { informe: vi.fn().mockReturnValue(of(NUEVO)), decidirInforme: vi.fn().mockReturnValue(of({})) };
      const { el } = montar(RevisarInformeReal, { r: 'informe-7', p: '2' }, api);
      expect(el.textContent).not.toContain('El pendiente cambió');
      expect(boton(el, 'Validar').disabled).toBe(false);
      boton(el, 'Validar').click();
      expect(api.decidirInforme).toHaveBeenCalledWith(7, 'validar', '');
    });
    it('sin id en r decide con el id mostrado', () => {
      const api = { informe: vi.fn().mockReturnValue(of(NUEVO)), decidirInforme: vi.fn().mockReturnValue(of({})) };
      const { el } = montar(RevisarInformeReal, { p: '2' }, api);
      expect(el.textContent).not.toContain('El pendiente cambió');
      boton(el, 'Validar').click();
      expect(api.decidirInforme).toHaveBeenCalledWith(7, 'validar', '');
    });
  });

  describe('pendiente desactualizado, a nivel HTTP (adaptador real)', () => {
    const ok = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
    const NUEVO = { id: 7, version: 3, estado: 'en_revision', fecha: '2026-06-02', devolucion: null };

    function montarHttp(consulta: Record<string, string>) {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          TutorAcademicoHttp,
          provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
          provideHttpClientTesting(),
          { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } } },
        ],
      });
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const http = TestBed.inject(HttpTestingController);
      const f = TestBed.createComponent(RevisarInformeReal);
      f.detectChanges();
      http.expectOne(`${environment.apiBaseUrl}/practicas/2/informe-final/`).flush(ok(NUEVO));
      f.detectChanges();
      return { f, http, el: f.nativeElement as HTMLElement };
    }

    it('con la cola en una versión anterior no se envía ningún POST al intentar decidir', () => {
      const { f, http, el } = montarHttp({ r: 'informe-4', p: '2' });
      expect(el.textContent).toContain('El pendiente cambió');
      escribir(el, 'Falta detallar');
      boton(el, 'Validar').click();
      boton(el, 'Devolver').click();
      f.detectChanges();
      http.expectNone((req) => req.url.includes('/informes-estudiante/'));
      http.verify();
    });

    it('con ids coincidentes el POST va al informe mostrado, no al de la URL', () => {
      const { http, el } = montarHttp({ r: 'informe-7', p: '2' });
      boton(el, 'Validar').click();
      const req = http.expectOne(`${environment.apiBaseUrl}/informes-estudiante/7/validar/`);
      expect(req.request.method).toBe('POST');
      req.flush(ok({}));
    });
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
