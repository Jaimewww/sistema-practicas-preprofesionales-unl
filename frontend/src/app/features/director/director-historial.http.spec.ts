import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { DirectorHistorialHttp, type HistorialEvento } from './director-historial.http';

describe('DirectorHistorialHttp', () => {
  let servicio: DirectorHistorialHttp;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [DirectorHistorialHttp, provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(DirectorHistorialHttp);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('consulta el historial público de la práctica y desenvuelve data', () => {
    const eventos: HistorialEvento[] = [
      {
        estado_anterior: null,
        estado_anterior_display: '',
        estado_nuevo: 'asignada',
        estado_nuevo_display: 'Asignada',
        autor: 'Coordinador Test',
        fecha: '2026-04-06T10:30:00Z',
        motivo: '',
      },
    ];
    let resultado: HistorialEvento[] | undefined;

    servicio.listar(8).subscribe((datos) => (resultado = datos));

    const solicitud = http.expectOne(`${environment.apiBaseUrl}/practicas/8/historial/`);
    expect(solicitud.request.method).toBe('GET');
    solicitud.flush({ success: true, message: '', data: eventos, errors: null, meta: {} });

    expect(resultado).toEqual(eventos);
  });
});
