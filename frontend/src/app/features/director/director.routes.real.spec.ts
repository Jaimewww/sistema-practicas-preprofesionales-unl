import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { PracticasApi } from '../practicas/practicas.api';
import { PracticasHttp } from '../practicas/practicas.http';
import { CierreHistorial } from './cierre-historial';
import { CierreHistorialReal } from './cierre-historial-real';
import { Cierres } from './cierres';
import { DirectorHistorialHttp } from './director-historial.http';
import { rutasDirector } from './director.routes';

function rutaHistorial(rutas: Route[]): Route {
  const cierre = rutas[0].children?.find((ruta) => ruta.path === 'cierre');
  const historial = cierre?.children?.find((ruta) => ruta.path === 'historial');
  if (!historial) throw new Error('Falta la ruta de historial');
  return historial;
}

describe('Rutas de Dirección según environment.useMock', () => {
  it('conserva el componente demo cuando useMock es true', () => {
    const rutas = rutasDirector(true);
    expect(rutaHistorial(rutas).component).toBe(CierreHistorial);
    expect(rutas[0].children?.find((ruta) => ruta.path === 'cierres')?.component).toBe(Cierres);
  });

  it('usa la variante y el servicio reales cuando useMock es false', () => {
    const ruta = rutaHistorial(rutasDirector(false));

    expect(ruta.component).toBe(CierreHistorialReal);
    expect(ruta.providers).toContain(DirectorHistorialHttp);
  });

  it('desde Cierres elige una práctica real antes de consultar su historial', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'director', children: rutasDirector(false) }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PracticasApi, useClass: PracticasHttp },
      ],
    });
    const harness = await RouterTestingHarness.create('/director/cierres');
    const http = TestBed.inject(HttpTestingController);
    const lista = http.expectOne(`${environment.apiBaseUrl}/practicas/`);
    expect(lista.request.method).toBe('GET');
    lista.flush({ success: true, data: [
      { id: 51, estudiante_id: 7, tipo: 'laboral', subtipo: 'pasantia', estado: 'cerrada', horas_requeridas: 240 },
    ], errors: null, meta: {} });
    http.expectNone((req) => req.url.endsWith('/historial/'));
    harness.detectChanges();

    const selector = harness.routeNativeElement?.querySelector('select');
    if (!selector) throw new Error('Falta el selector de prácticas reales');
    selector.value = '51';
    selector.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/director/cierres?p=51');
    const historial = http.expectOne(`${environment.apiBaseUrl}/practicas/51/historial/`);
    expect(historial.request.method).toBe('GET');
    historial.flush({ success: true, data: [{
      estado_anterior: null, estado_anterior_display: '', estado_nuevo: 'asignada', estado_nuevo_display: 'Asignada',
      autor: 'Coordinación de prueba', fecha: '2026-04-06T10:30:00Z', motivo: '',
    }], errors: null, meta: {} });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Coordinación de prueba');
    http.verify();
  });
});
