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
import type { Practica } from '../practicas/practica.model';
import { PracticaEstudianteHttp } from './practica-estudiante.http';

describe('PracticaEstudianteHttp', () => {
  let servicio: PracticaEstudianteHttp;
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;
  const ok = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
  const PRACTICA: Practica = { id: 1, estudiante_id: 7, tipo: 'laboral', subtipo: 'pasantia', estado: 'en_curso', horas_requeridas: 160 };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PracticaEstudianteHttp, provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(PracticaEstudianteHttp);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.inject(SesionService).limpiarSesion();
  });

  it('practica: GET /practicas/{id}/ devuelve la tarjeta tal cual', async () => {
    const p = firstValueFrom(servicio.practica(1));
    const req = http.expectOne(`${base}/practicas/1/`);
    expect(req.request.method).toBe('GET');
    req.flush(ok(PRACTICA));
    expect(await p).toEqual(PRACTICA);
  });

  it('practica: un 404 llega como ApiError(404)', async () => {
    const p = firstValueFrom(servicio.practica(99));
    http
      .expectOne(`${base}/practicas/99/`)
      .flush({ success: false, message: 'No encontrado.', data: null, errors: { code: 'no_encontrado', detail: 'No encontrado.' }, meta: {} }, { status: 404, statusText: 'Not Found' });
    const e = (await p.catch((x: ApiError) => x)) as ApiError;
    expect(e.status).toBe(404);
  });
});
