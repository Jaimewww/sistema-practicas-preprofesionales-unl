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
import { PracticaEstudianteHttp, type PracticaEstudiante } from './practica-estudiante.http';

describe('PracticaEstudianteHttp', () => {
  let servicio: PracticaEstudianteHttp;
  let http: HttpTestingController;
  const base = environment.apiBaseUrl;
  const ok = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
  const PRACTICA: PracticaEstudiante = {
    id: 1,
    estudiante_id: 7,
    tipo: 'laboral',
    subtipo: 'ayudantia_investigacion',
    estado: 'en_curso',
    horas_requeridas: 160,
    periodo: { id: 3, nombre: '2026-2027 S1', fecha_inicio: '2026-10-05', fecha_fin: '2027-02-26' },
    entidad: { id: 2, nombre: 'GAD Municipal de Loja' },
    tutor_academico: { id: 11, nombre: 'Roberto Paredes' },
    tutor_entidad: { id: 12, nombre: 'Ana Torres' },
    fecha_inicio_real: '2026-10-12',
  };
  const SIN_ASIGNAR: PracticaEstudiante = { ...PRACTICA, entidad: null, tutor_academico: null, tutor_entidad: null, fecha_inicio_real: null };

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

  it('practica: GET /practicas/{id}/?vista=estudiante devuelve la ficha ampliada tal cual', async () => {
    const p = firstValueFrom(servicio.practica(1));
    const req = http.expectOne(`${base}/practicas/1/?vista=estudiante`);
    expect(req.request.method).toBe('GET');
    req.flush(ok(PRACTICA));
    expect(await p).toEqual(PRACTICA);
  });

  it('practica: los campos opcionales en null llegan como null, sin completarlos', async () => {
    const p = firstValueFrom(servicio.practica(1));
    http.expectOne(`${base}/practicas/1/?vista=estudiante`).flush(ok(SIN_ASIGNAR));
    const ficha = await p;
    expect(ficha.entidad).toBeNull();
    expect(ficha.tutor_academico).toBeNull();
    expect(ficha.tutor_entidad).toBeNull();
    expect(ficha.fecha_inicio_real).toBeNull();
    expect(ficha.periodo).toEqual(PRACTICA.periodo);
  });

  it('practica: un 404 llega como ApiError(404)', async () => {
    const p = firstValueFrom(servicio.practica(99));
    http
      .expectOne(`${base}/practicas/99/?vista=estudiante`)
      .flush({ success: false, message: 'No encontrado.', data: null, errors: { code: 'no_encontrado', detail: 'No encontrado.' }, meta: {} }, { status: 404, statusText: 'Not Found' });
    const e = (await p.catch((x: ApiError) => x)) as ApiError;
    expect(e.status).toBe(404);
  });
});
