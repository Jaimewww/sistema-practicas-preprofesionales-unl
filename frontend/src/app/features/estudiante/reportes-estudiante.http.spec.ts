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
import { ReportesEstudianteHttp } from './reportes-estudiante.http';
import type { ReporteEstudiante } from './reportes-estudiante.http';

describe('ReportesEstudianteHttp', () => {
  let servicio: ReportesEstudianteHttp;
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;
  const ok = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
  const fallo = (code: string, detail: string, errors: unknown = { code, detail }) => ({ success: false, message: detail, data: null, errors, meta: {} });
  const pdf = (nombre: string) => new File(['%PDF-1.4'], nombre, { type: 'application/pdf' });

  const DETALLE: ReporteEstudiante = {
    id: 9,
    semana: 3,
    horas_reportadas: 20,
    estado: 'devuelto',
    fecha_registro: '2026-11-20T10:00:00Z',
    devolucion: { observacion: 'Falta la firma', autor_id: 4, fecha: '2026-11-21T09:00:00Z' },
    actividades: 'Levantamiento de requisitos',
    version: 1,
    evidencias: [{ id: 5, version: 1, autor_id: 7, estado_revision: 'devuelto', nombre: 'semana3.pdf', tamano_bytes: 1024, subida_en: '2026-11-20T10:00:00Z', descarga: '/api/v1/reportes/9/evidencias/5/' }],
    devoluciones: [{ observacion: 'Falta la firma', autor_id: 4, fecha: '2026-11-21T09:00:00Z' }],
    confirmacion: { tutor_entidad_id: 8, fecha: '2026-11-22T08:00:00Z' },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ReportesEstudianteHttp, provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(ReportesEstudianteHttp);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.inject(SesionService).limpiarSesion();
  });

  it('reportes: GET /practicas/{id}/reportes/ devuelve la lista tal cual, en el orden del API', async () => {
    const segundo = { ...DETALLE, id: 10, semana: 4, estado: 'en_revision' as const, devolucion: null, devoluciones: [] };
    const p = firstValueFrom(servicio.reportes(2));
    const req = http.expectOne(`${base}/practicas/2/reportes/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok([DETALLE, segundo]));
    expect(await p).toEqual([DETALLE, segundo]);
  });

  it('reporte: GET /reportes/{id}/ devuelve el detalle con evidencias y devolución', async () => {
    const p = firstValueFrom(servicio.reporte(9));
    const req = http.expectOne(`${base}/reportes/9/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok(DETALLE));
    expect(await p).toEqual(DETALLE);
  });

  it('reporte: un 404 llega como ApiError(404) sin inventar un detalle', async () => {
    const p = firstValueFrom(servicio.reporte(99));
    http.expectOne(`${base}/reportes/99/`).flush(fallo('no_encontrado', 'No encontrado.'), { status: 404, statusText: 'Not Found' });
    const e = (await p.catch((x: ApiError) => x)) as ApiError;
    expect(e.status).toBe(404);
    expect(e.code).toBe('no_encontrado');
  });

  it('horas: GET /practicas/{id}/horas/', async () => {
    const horas = { horas_validadas: 40, horas_en_revision: 20, horas_requeridas: 240, horas_faltantes: 200, semana_en_revision: true };
    const p = firstValueFrom(servicio.horas(2));
    const req = http.expectOne(`${base}/practicas/2/horas/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok(horas));
    expect(await p).toEqual(horas);
  });

  describe('crear', () => {
    it('POST multipart con semana, horas, actividades y cada PDF bajo la clave repetida `evidencias`', async () => {
      const a = pdf('a.pdf');
      const b = pdf('b.pdf');
      const p = firstValueFrom(servicio.crear(2, { semana: 3, horas_reportadas: 20, actividades: 'Levantamiento', evidencias: [a, b] }));
      const req = http.expectOne(`${base}/practicas/2/reportes/`);
      expect(req.request.method).toBe('POST');
      const cuerpo = req.request.body as FormData;
      expect(cuerpo).toBeInstanceOf(FormData);
      expect([...cuerpo.keys()].sort()).toEqual(['actividades', 'evidencias', 'evidencias', 'horas_reportadas', 'semana']);
      expect(cuerpo.get('semana')).toBe('3');
      expect(cuerpo.get('horas_reportadas')).toBe('20');
      expect(cuerpo.get('actividades')).toBe('Levantamiento');
      expect(cuerpo.getAll('evidencias').map((f) => (f as File).name)).toEqual(['a.pdf', 'b.pdf']);
      // Sin Content-Type explícito: el navegador pone el borde multipart.
      expect(req.request.headers.has('Content-Type')).toBe(false);
      const creado = { id: 11, practica_id: 2, semana: 3, horas_reportadas: 20, estado: 'en_revision', requiere_revision: false, fecha_registro: '2026-11-30T10:00:00Z' };
      req.flush(ok(creado), { status: 201, statusText: 'Created' });
      expect(await p).toEqual(creado);
    });

    it('un 400 de validación conserva los errores por campo', async () => {
      const p = firstValueFrom(servicio.crear(2, { semana: 3, horas_reportadas: 20, actividades: 'x', evidencias: [pdf('a.pdf')] }));
      http
        .expectOne(`${base}/practicas/2/reportes/`)
        .flush(fallo('', 'Datos inválidos.', { evidencias: ['Adjunte al menos un archivo PDF.'] }), { status: 400, statusText: 'Bad Request' });
      const e = (await p.catch((x: ApiError) => x)) as ApiError;
      expect(e.status).toBe(400);
      expect(e.campos['evidencias']).toBeTruthy();
    });
  });

  describe('reenviar', () => {
    it('sin archivos: POST /reportes/{id}/reenviar/ con cuerpo vacío', async () => {
      const p = firstValueFrom(servicio.reenviar(9));
      const req = http.expectOne(`${base}/reportes/9/reenviar/`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toBeNull();
      const reenviado = { id: 9, practica_id: 2, semana: 3, horas_reportadas: 20, estado: 'en_revision' };
      req.flush(ok(reenviado));
      expect(await p).toEqual(reenviado);
    });

    it('con archivos: multipart solo con `evidencias`', async () => {
      const p = firstValueFrom(servicio.reenviar(9, [pdf('nueva.pdf')]));
      const req = http.expectOne(`${base}/reportes/9/reenviar/`);
      const cuerpo = req.request.body as FormData;
      expect(cuerpo).toBeInstanceOf(FormData);
      expect([...cuerpo.keys()]).toEqual(['evidencias']);
      expect((cuerpo.get('evidencias') as File).name).toBe('nueva.pdf');
      req.flush(ok({ id: 9, practica_id: 2, semana: 3, horas_reportadas: 20, estado: 'en_revision' }));
      await p;
    });

    it('409 reporte_no_devuelto llega como ApiError(409)', async () => {
      const p = firstValueFrom(servicio.reenviar(9));
      http
        .expectOne(`${base}/reportes/9/reenviar/`)
        .flush(fallo('reporte_no_devuelto', 'Solo se puede reenviar un reporte devuelto.'), { status: 409, statusText: 'Conflict' });
      const e = (await p.catch((x: ApiError) => x)) as ApiError;
      expect(e.status).toBe(409);
      expect(e.code).toBe('reporte_no_devuelto');
    });
  });

  describe('descargarEvidencia', () => {
    const RUTA = '/api/v1/reportes/9/evidencias/5/';
    const URL_OK = new URL(environment.apiBaseUrl).origin + RUTA;

    it('GET blob autenticado a la ruta del contrato, sin /archivo/ ni /api/v1 duplicado', async () => {
      TestBed.inject(SesionService).guardarTokens('tok-123');
      const p = firstValueFrom(servicio.descargarEvidencia(RUTA));
      const req = http.expectOne(URL_OK);
      expect(req.request.url).not.toContain('/archivo/');
      expect(req.request.url).not.toContain('/api/v1/api/v1');
      expect(req.request.method).toBe('GET');
      expect(req.request.responseType).toBe('blob');
      expect(req.request.headers.get('Authorization')).toBe('Bearer tok-123');
      const blob = new Blob(['%PDF'], { type: 'application/pdf' });
      req.flush(blob);
      expect(await p).toBe(blob);
    });

    it('un 404 se traduce al mensaje de descarga', async () => {
      const p = firstValueFrom(servicio.descargarEvidencia(RUTA));
      http.expectOne(URL_OK).flush(new Blob(['{}']), { status: 404, statusText: 'x' });
      const e = (await p.catch((x: ApiError) => x)) as ApiError;
      expect(e.status).toBe(404);
      expect(e.detail).toBe('El archivo ya no está disponible.');
    });

    it('rechaza una ruta de otro origen sin enviar ninguna petición', async () => {
      const e = (await firstValueFrom(servicio.descargarEvidencia('https://evil.example/api/v1/x/')).catch((x: ApiError) => x)) as ApiError;
      expect(e.status).toBe(-1);
      expect(e.detail).toBe('No se pudo descargar el archivo.');
      http.expectNone(() => true);
    });
  });
});
