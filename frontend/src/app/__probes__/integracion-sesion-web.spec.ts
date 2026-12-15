import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { App } from '../app';
import { routes } from '../app.routes';
import { apiErrorInterceptor } from '../core/api/api-error.interceptor';
import { authInterceptor } from '../core/auth/auth.interceptor';
import { DEMO_MODE } from '../core/auth/dashboard.guard';
import { SesionService } from '../core/auth/sesion.service';
import { environment } from '../../environments/environment';

/**
 * S2/T2: carga en frío de una URL profunda con la sesión del navegador.
 *
 * Arranca una app real con el `SesionService` en memoria vacío y sin tokens en
 * `localStorage`/`sessionStorage`: la única credencial posible es la cookie
 * HttpOnly. El guard/router debe esperar `POST /auth/session/refresh/` (con
 * credenciales y `X-PPP-Session: 1`), pedir `GET /me/` con el access de esa
 * respuesta y recién entonces abrir la ruta pedida. Se observa solo el HTTP y la
 * UI públicos; no se llaman métodos internos ni se espía el reloj.
 */

const REFRESCO = `${environment.apiBaseUrl}/auth/session/refresh/`;
const PERFIL = `${environment.apiBaseUrl}/me/`;
const CIERRE = `${environment.apiBaseUrl}/auth/session/logout/`;
const RUTA_PROFUNDA = '/estudiante/mis-practicas?semana=2';

const sobre = <T>(data: T) => ({ success: true, message: '', data, errors: null, meta: {} });
const error401 = {
  success: false,
  message: 'Autenticación requerida.',
  data: null,
  errors: { detail: 'Se requiere autenticación.', code: 'no_autenticado' },
  meta: {},
};

/** Cede el turno para que la navegación/guarda emita su petición; no mide tiempo. */
const siguienteTurno = () => new Promise<void>((resolver) => setTimeout(resolver, 0));

function valoresDe(almacen: Storage): string[] {
  return Array.from({ length: almacen.length }, (_, indice) => almacen.getItem(almacen.key(indice)!) ?? '');
}

describe('S2 carga en frío: restauración con la cookie del navegador', () => {
  let http: HttpTestingController;
  let router: Router;
  let sesion: SesionService;
  let fixture: ComponentFixture<App>;

  afterEach(() => {
    http?.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  /** App real con navegación inicial desactivada: la primera navegación es la URL pedida. */
  function arrancar(demo = false): void {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withDisabledInitialNavigation()),
        provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
        provideHttpClientTesting(),
        { provide: DEMO_MODE, useValue: demo },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    sesion = TestBed.inject(SesionService);
    fixture = TestBed.createComponent(App);
    fixture.detectChanges();
  }

  it('restaura la cookie, espera /me/ y conserva la ruta pedida con su query', async () => {
    arrancar();
    expect(sesion.accessToken()).toBeNull();
    expect(sesion.perfil()).toBeNull();

    const navegacion = router.navigateByUrl(RUTA_PROFUNDA);
    await siguienteTurno();

    const refresco = http.expectOne(REFRESCO);
    expect(refresco.request.method).toBe('POST');
    expect(refresco.request.withCredentials).toBe(true);
    expect(refresco.request.headers.get('X-PPP-Session')).toBe('1');
    refresco.flush(sobre({ access: 'access-carga' }));

    await siguienteTurno();
    const perfil = http.expectOne(PERFIL);
    expect(perfil.request.method).toBe('GET');
    expect(perfil.request.headers.get('Authorization')).toBe('Bearer access-carga');
    perfil.flush(sobre({ nombre: 'Luciana Mendieta', rol: 'estudiante' }));

    expect(await navegacion).toBe(true);
    expect(router.url).toBe(RUTA_PROFUNDA);

    fixture.detectChanges();
    const vista = fixture.nativeElement as HTMLElement;
    const cuenta = vista.querySelector('.usuario__nombre');
    expect(cuenta?.textContent).toContain('Luciana Mendieta');
    expect(cuenta?.textContent).toContain('Estudiante');

    for (const almacen of [localStorage, sessionStorage]) {
      expect(valoresDe(almacen)).not.toContain('access-carga');
      expect(almacen.getItem('ppp_refresh')).toBeNull();
    }
  });

  it('con la cookie vencida hace un solo intento, va a /login y no deja access', async () => {
    arrancar();
    const navegacion = router.navigateByUrl('/estudiante/mis-practicas');
    await siguienteTurno();

    const refresco = http.expectOne(REFRESCO);
    expect(refresco.request.withCredentials).toBe(true);
    refresco.flush(error401, { status: 401, statusText: 'Unauthorized' });

    await navegacion;

    expect(router.url).toBe('/login');
    http.expectNone(PERFIL);
    expect(http.match(REFRESCO)).toEqual([]);
    expect(sesion.autenticado()).toBe(false);
    expect(sesion.accessToken()).toBeNull();
    expect(sesion.perfil()).toBeNull();
  });

  it('el demo no usa la cookie ni el HTTP de restauración', async () => {
    arrancar(true);

    const navegacion = router.navigateByUrl(RUTA_PROFUNDA);

    expect(await navegacion).toBe(true);
    expect(router.url).toBe(RUTA_PROFUNDA);
    expect(http.match(() => true)).toEqual([]);
    expect(sesion.autenticado()).toBe(false);
  });

  it('el menú de la cuenta cierra la sesión del navegador y limpia la memoria', async () => {
    arrancar();
    const navegacion = router.navigateByUrl('/estudiante');
    await siguienteTurno();
    http.expectOne(REFRESCO).flush(sobre({ access: 'access-carga' }));
    await siguienteTurno();
    http.expectOne(PERFIL).flush(sobre({ nombre: 'Luciana Mendieta', rol: 'estudiante' }));
    await navegacion;
    fixture.detectChanges();

    const vista = fixture.nativeElement as HTMLElement;
    (vista.querySelector('.usuario__boton') as HTMLButtonElement).click();
    fixture.detectChanges();
    const salir = [...vista.querySelectorAll<HTMLElement>('button, a')].find((opcion) =>
      opcion.textContent?.includes('Cerrar sesión'),
    );
    expect(salir).toBeDefined();
    salir!.click();
    await siguienteTurno();

    const cierre = http.expectOne(CIERRE);
    expect(cierre.request.method).toBe('POST');
    expect(cierre.request.withCredentials).toBe(true);
    expect(cierre.request.headers.get('X-PPP-Session')).toBe('1');
    cierre.flush(sobre(null));
    await siguienteTurno();

    expect(sesion.autenticado()).toBe(false);
    expect(sesion.accessToken()).toBeNull();
    expect(sesion.perfil()).toBeNull();
  });
});
