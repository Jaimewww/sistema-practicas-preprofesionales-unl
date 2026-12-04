/// <reference types="vitest/globals" />
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { apiErrorInterceptor } from '../../core/api/api-error.interceptor';
import type { ApiError } from '../../core/api/envelope';
import { SesionService } from '../../core/auth/sesion.service';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { TutorAcademicoHttp } from './tutor-academico.http';

describe('TutorAcademicoHttp', () => {
  let servicio: TutorAcademicoHttp;
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;
  const ok = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
  const fallo = (code: string, detail: string, errors: unknown = { code, detail }) => ({ success: false, message: detail, data: null, errors, meta: {} });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [TutorAcademicoHttp, provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(TutorAcademicoHttp);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('pendientes: GET /pendientes/ deriva el tipo de la clave y conserva el orden', async () => {
    const p = firstValueFrom(servicio.pendientes());
    const req = http.expectOne(`${base}/pendientes/`);
    expect(req.request.method).toBe('GET');
    req.flush(
      ok([
        { clave: 'informe-4', id: 4, practica_id: 2, version: 1, estado: 'en_revision' },
        { id: 9, practica_id: 3, semana: 5, horas_reportadas: 20, estado: 'en_revision' },
      ]),
    );
    const lista = await p;
    expect(lista.map((x) => x.tipo)).toEqual(['informe', 'reporte']);
    expect(lista[0]).toMatchObject({ clave: 'informe-4', id: 4 });
    expect(lista[1]).toMatchObject({ id: 9, semana: 5 });
  });

  it('reporte: GET /reportes/{id}/', async () => {
    const p = firstValueFrom(servicio.reporte(9));
    const req = http.expectOne(`${base}/reportes/9/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok({ id: 9, semana: 5, horas_reportadas: 20, estado: 'en_revision', fecha_registro: '2026-05-01', devolucion: null, actividades: 'x', version: 1, evidencias: [], devoluciones: [] }));
    expect((await p).actividades).toBe('x');
  });

  it('informe: GET /practicas/{id}/informe-final/ y el 404 llega como ApiError', async () => {
    const p = firstValueFrom(servicio.informe(2));
    const req = http.expectOne(`${base}/practicas/2/informe-final/`);
    expect(req.request.method).toBe('GET');
    req.flush(fallo('no_encontrado', 'No existe.'), { status: 404, statusText: 'Not Found' });
    const e = (await p.catch((x) => x)) as ApiError;
    expect(e.status).toBe(404);
  });

  it('reporte validar: POST sin observación', async () => {
    const p = firstValueFrom(servicio.decidirReporte(9, 'validar'));
    const req = http.expectOne(`${base}/reportes/9/validar/`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush(ok({}));
    await p;
  });

  it('reporte devolver: POST con {observacion}', async () => {
    const p = firstValueFrom(servicio.decidirReporte(9, 'devolver', 'Falta evidencia'));
    const req = http.expectOne(`${base}/reportes/9/devolver/`);
    expect(req.request.body).toEqual({ observacion: 'Falta evidencia' });
    req.flush(ok({}));
    await p;
  });

  it('informe validar y devolver', async () => {
    const v = firstValueFrom(servicio.decidirInforme(4, 'validar'));
    const r1 = http.expectOne(`${base}/informes-estudiante/4/validar/`);
    expect(r1.request.body).toBeNull();
    r1.flush(ok({}));
    await v;
    const d = firstValueFrom(servicio.decidirInforme(4, 'devolver', 'Corregir'));
    const r2 = http.expectOne(`${base}/informes-estudiante/4/devolver/`);
    expect(r2.request.body).toEqual({ observacion: 'Corregir' });
    r2.flush(ok({}));
    await d;
  });

  it.each([
    [409, 'reporte_no_en_revision'],
    [403, 'prohibido'],
    [404, 'no_encontrado'],
  ])('mapea el %i a ApiError', async (status, code) => {
    const p = firstValueFrom(servicio.decidirReporte(9, 'validar'));
    http.expectOne(`${base}/reportes/9/validar/`).flush(fallo(code, 'Mensaje del servidor.'), { status, statusText: 'x' });
    const e = (await p.catch((x) => x)) as ApiError;
    expect(e.status).toBe(status);
    expect(e.code).toBe(code);
    expect(e.detail).toBe('Mensaje del servidor.');
  });

  it('400 expone errors.observacion en campos', async () => {
    const p = firstValueFrom(servicio.decidirReporte(9, 'devolver', ''));
    http.expectOne(`${base}/reportes/9/devolver/`).flush(fallo('validacion', 'Datos inválidos', { observacion: ['Obligatoria.'] }), { status: 400, statusText: 'Bad' });
    const e = (await p.catch((x) => x)) as ApiError;
    expect(e.status).toBe(400);
    expect(e.campos['observacion']).toBeTruthy();
  });

  it('practicas y practica: GET /practicas/ y GET /practicas/{id}/', async () => {
    const lista = firstValueFrom(servicio.practicas());
    const rLista = http.expectOne(`${base}/practicas/`);
    expect(rLista.request.method).toBe('GET');
    rLista.flush(ok([{ id: 5, estudiante_id: 2, tipo: 'laboral', subtipo: 'practica', estado: 'en_revision_final', horas_requeridas: 160 }]));
    expect((await lista)[0].id).toBe(5);

    const detalle = firstValueFrom(servicio.practica(5));
    const rDetalle = http.expectOne(`${base}/practicas/5/`);
    expect(rDetalle.request.method).toBe('GET');
    rDetalle.flush(ok({ id: 5, estudiante_id: 2, tipo: 'laboral', subtipo: 'practica', estado: 'en_revision_final', horas_requeridas: 160 }));
    expect((await detalle).estado).toBe('en_revision_final');
  });

  it('registrarEvaluacion: POST /practicas/{id}/evaluacion/ con solo porcentaje y 409 como ApiError', async () => {
    const okResp = firstValueFrom(servicio.registrarEvaluacion(5, 70));
    const rOk = http.expectOne(`${base}/practicas/5/evaluacion/`);
    expect(rOk.request.method).toBe('POST');
    expect(rOk.request.body).toEqual({ porcentaje: 70 });
    rOk.flush(ok({ id: 1, practica_id: 5, porcentaje: '70.00', resultado: 'aprobada', autor_id: 3, fecha: '2026-06-05T10:00:00Z' }), {
      status: 201,
      statusText: 'Created',
    });
    expect((await okResp).resultado).toBe('aprobada');

    const failResp = firstValueFrom(servicio.registrarEvaluacion(6, 90));
    http
      .expectOne(`${base}/practicas/6/evaluacion/`)
      .flush(fallo('falta_informe_externo', 'Falta el informe del proyecto de vinculación.'), { status: 409, statusText: 'Conflict' });
    const err = (await failResp.catch((x) => x)) as ApiError;
    expect(err.status).toBe(409);
    expect(err.code).toBe('falta_informe_externo');
  });

  describe('descargarEvidencia', () => {
    const RUTA = '/api/v1/reportes/2/evidencias/5/';
    const URL_OK = 'http://localhost:8000/api/v1/reportes/2/evidencias/5/';

    it('GET blob a la URL completa sin duplicar /api/v1 y devuelve el blob', async () => {
      TestBed.inject(SesionService).guardarTokens('tok-123');
      const p = firstValueFrom(servicio.descargarEvidencia(RUTA));
      const req = http.expectOne(URL_OK);
      expect(req.request.url).not.toContain('/api/v1/api/v1');
      expect(req.request.method).toBe('GET');
      expect(req.request.responseType).toBe('blob');
      expect(req.request.headers.get('Authorization')).toBe('Bearer tok-123');
      const blob = new Blob(['%PDF'], { type: 'application/pdf' });
      req.flush(blob);
      expect(await p).toBe(blob);
    });

    it.each([
      [403, 'No tienes permiso para descargar este archivo.'],
      [404, 'El archivo ya no está disponible.'],
      [401, 'Tu sesión terminó. Vuelve a iniciar sesión.'],
      [500, 'No se pudo descargar el archivo.'],
    ])('%i se traduce al mensaje del adaptador', async (status, detalle) => {
      const p = firstValueFrom(servicio.descargarEvidencia(RUTA));
      http.expectOne(URL_OK).flush(new Blob(['{}']), { status, statusText: 'x' });
      const e = (await p.catch((x: ApiError) => x)) as ApiError;
      expect(e.status).toBe(status);
      expect(e.detail).toBe(detalle);
    });

    it('sin conexión (0) se traduce', async () => {
      const p = firstValueFrom(servicio.descargarEvidencia(RUTA));
      http.expectOne(URL_OK).error(new ProgressEvent('error'));
      const e = (await p.catch((x: ApiError) => x)) as ApiError;
      expect(e.detail).toBe('No se pudo conectar con el servidor.');
    });

    it.each(['https://evil.example/api/v1/x/', '//evil.example/x', 'reportes/2/', '', '/\\evil.example/x'])('rechaza %j sin enviar ninguna petición', async (ruta) => {
      const e = (await firstValueFrom(servicio.descargarEvidencia(ruta)).catch((x: ApiError) => x)) as ApiError;
      expect(e.detail).toBe('No se pudo descargar el archivo.');
      http.expectNone(() => true);
    });
  });
});
