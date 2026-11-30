/// <reference types="vitest/globals" />
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { apiErrorInterceptor } from '../../core/api/api-error.interceptor';
import type { ApiError } from '../../core/api/envelope';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { TutorEntidadHttp } from './tutor-entidad.http';

describe('TutorEntidadHttp', () => {
  let servicio: TutorEntidadHttp;
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;
  const ok = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
  const fallo = (code: string, detail: string) => ({ success: false, message: detail, data: null, errors: { code, detail }, meta: {} });
  const REPORTE = { id: 9, semana: 2, horas_reportadas: 10, estado: 'en_revision', fecha_registro: '2026-05-01', devolucion: null, actividades: 'x', version: 1, evidencias: [], devoluciones: [], confirmacion: null };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [TutorEntidadHttp, provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(TutorEntidadHttp);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('practicas: GET /practicas/', async () => {
    const p = firstValueFrom(servicio.practicas());
    const req = http.expectOne(`${base}/practicas/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok([{ id: 3, estudiante_id: 1, tipo: 'laboral', subtipo: 'a', estado: 'en_curso', horas_requeridas: 240 }]));
    expect((await p)[0].id).toBe(3);
  });

  it('reportesDePractica: GET /practicas/{id}/reportes/ con confirmacion', async () => {
    const p = firstValueFrom(servicio.reportesDePractica(3));
    const req = http.expectOne(`${base}/practicas/3/reportes/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok([REPORTE, { ...REPORTE, id: 10, confirmacion: { tutor_entidad_id: 5, fecha: '2026-05-02T10:00:00Z' } }]));
    const l = await p;
    expect(l[0].confirmacion).toBeNull();
    expect(l[1].confirmacion).toEqual({ tutor_entidad_id: 5, fecha: '2026-05-02T10:00:00Z' });
  });

  it('reporte: GET /reportes/{id}/', async () => {
    const p = firstValueFrom(servicio.reporte(9));
    const req = http.expectOne(`${base}/reportes/9/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok(REPORTE));
    expect((await p).id).toBe(9);
  });

  it('confirmar: POST /reportes/{id}/confirmacion/ sin cuerpo', async () => {
    const p = firstValueFrom(servicio.confirmar(9));
    const req = http.expectOne(`${base}/reportes/9/confirmacion/`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush(ok({ id: 1, reporte_id: 9, tutor_entidad_id: 5, fecha: '2026-05-02T10:00:00Z' }));
    expect((await p).reporte_id).toBe(9);
  });

  it.each([
    [401, 'no_autenticado'],
    [403, 'permiso_denegado'],
    [404, 'no_encontrado'],
    [409, 'confirmacion_duplicada'],
  ])('confirmar: %i se mapea a ApiError', async (status, code) => {
    const p = firstValueFrom(servicio.confirmar(9)).catch((e: ApiError) => e);
    http.expectOne(`${base}/reportes/9/confirmacion/`).flush(fallo(code, 'detalle'), { status, statusText: 'x' });
    const e = await p;
    expect(e).toMatchObject({ status, code, detail: 'detalle' });
  });
});
