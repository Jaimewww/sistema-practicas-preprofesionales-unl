import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../environments/environment';
import { apiErrorInterceptor } from '../core/api/api-error.interceptor';
import type { Envelope } from '../core/api/envelope';
import { authInterceptor } from '../core/auth/auth.interceptor';
import { DEMO_MODE } from '../core/auth/dashboard.guard';
import { SesionService } from '../core/auth/sesion.service';
import { TIPOS_ALERTA } from '../core/demo';
import { Shell } from './shell';

/**
 * Contrato público de la campana de notificaciones (S3, L10).
 *
 * Solo DOM y HTTP: no importa clases de producción que aún no existen.
 *   - Botón: `header .campana` con `aria-expanded` y `aria-controls="id-del-panel"`.
 *   - Panel abierto: el elemento con ese id, con `role="region"` o `role="dialog"`
 *     y nombre accesible que menciona «Notificaciones».
 *   - Carga: `[role="status"]` con texto «Cargando…».
 *   - Datos: un `<li>` por alerta con la etiqueta de `TIPOS_ALERTA` y el id de la
 *     práctica, más el conteo de alertas activas en el texto del panel.
 *   - Vacío: texto «No hay alertas». Error: mensaje del servidor y botón «Reintentar».
 *   - Demo: estado explícito de demostración y ninguna petición HTTP.
 *   - Solo GET /alertas/: nunca se marca una alerta como leída.
 */
describe('Shell · campana de notificaciones (S3)', () => {
  const URL_ALERTAS = `${environment.apiBaseUrl}/alertas/`;
  const TOKEN = 'token-de-prueba';

  const ALERTAS = [
    { id: 11, tipo: 'reporte_no_enviado', practica_id: 7, fecha: '2026-05-20' },
    { id: 12, tipo: 'rezago', practica_id: 9, fecha: '2026-05-18' },
  ] as const;

  @Component({ template: '<p class="pagina-de-prueba">contenido</p>' })
  class Pagina {}

  interface Montaje {
    fixture: ComponentFixture<Shell>;
    vista: HTMLElement;
    http: HttpTestingController;
  }

  async function montar(demo: boolean): Promise<Montaje> {
    TestBed.configureTestingModule({
      imports: [Shell],
      providers: [
        provideRouter([{ path: 'estudiante', component: Pagina, title: 'Tablero · Prácticas UNL' }]),
        provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
        provideHttpClientTesting(),
        { provide: DEMO_MODE, useValue: demo },
      ],
    });
    if (!demo) TestBed.inject(SesionService).guardarTokens(TOKEN);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/estudiante');
    const fixture = TestBed.createComponent(Shell);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, vista: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
  }

  const botonCampana = (vista: HTMLElement): HTMLButtonElement =>
    vista.querySelector<HTMLButtonElement>('header .campana')!;

  /** El panel que anuncia `aria-controls` del botón, o `null` si no está en el DOM. */
  function panel(vista: HTMLElement): HTMLElement | null {
    const id = botonCampana(vista)?.getAttribute('aria-controls');
    return id ? vista.querySelector<HTMLElement>(`#${id}`) : null;
  }

  function panelAbierto(vista: HTMLElement): HTMLElement {
    const abierto = panel(vista);
    expect(abierto, 'la campana debe abrir el panel que anuncia aria-controls').not.toBeNull();
    return abierto!;
  }

  function nombreAccesible(elemento: Element): string {
    const etiqueta = elemento.getAttribute('aria-label');
    if (etiqueta) return etiqueta;
    const referenciado = elemento.ownerDocument.getElementById(elemento.getAttribute('aria-labelledby') ?? '');
    return (referenciado?.textContent ?? elemento.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function pulsarCampana({ fixture, vista }: Montaje): void {
    botonCampana(vista).click();
    fixture.detectChanges();
  }

  const sinEspacios = (elemento: Element): string => (elemento.textContent ?? '').replace(/\s+/g, ' ').trim();

  function exito<T>(data: T): Envelope<T> {
    return { success: true, message: '', data, errors: null, meta: {} };
  }

  function fallo(detail: string, code: string): Envelope<null> {
    return { success: false, message: '', data: null, errors: { detail, code }, meta: {} };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('empieza cerrada, sin contador y sin pedir alertas a la API', async () => {
    const montaje = await montar(false);
    const boton = botonCampana(montaje.vista);

    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(panel(montaje.vista)).toBeNull();
    expect(montaje.vista.querySelector('.campana b')).toBeNull();
    montaje.http.expectNone(URL_ALERTAS);
  });

  it('al pulsarla abre una región accesible, muestra la carga y pide GET /alertas/ una vez con la sesión', async () => {
    const montaje = await montar(false);
    pulsarCampana(montaje);

    const boton = botonCampana(montaje.vista);
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    const abierto = panelAbierto(montaje.vista);
    expect(['region', 'dialog']).toContain(abierto.getAttribute('role'));
    expect(nombreAccesible(abierto)).toMatch(/notificaciones/i);
    expect(abierto.querySelector('[role="status"]')?.textContent).toMatch(/cargando/i);

    const peticion = montaje.http.expectOne(URL_ALERTAS);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    peticion.flush(exito([]));
    await montaje.fixture.whenStable();
    montaje.fixture.detectChanges();
  });

  it('cuenta las alertas activas, pinta una fila legible por alerta y no marca nada como leído', async () => {
    const montaje = await montar(false);
    pulsarCampana(montaje);
    montaje.http.expectOne(URL_ALERTAS).flush(exito(ALERTAS));
    await montaje.fixture.whenStable();
    montaje.fixture.detectChanges();

    const abierto = panelAbierto(montaje.vista);
    expect(sinEspacios(abierto)).toMatch(/2\s+alertas|alertas[^0-9]{0,12}2\b/i);

    const filas = [...abierto.querySelectorAll('li')].map((fila) => sinEspacios(fila));
    expect(filas).toHaveLength(2);
    expect(
      filas.some((f) => f.includes(TIPOS_ALERTA.reporte_no_enviado) && /pr[áa]ctica/i.test(f) && /\b7\b/.test(f)),
    ).toBe(true);
    expect(
      filas.some((f) => f.includes(TIPOS_ALERTA.rezago) && /pr[áa]ctica/i.test(f) && /\b9\b/.test(f)),
    ).toBe(true);

    // Cerrar y volver a abrir reutiliza lo cargado: una sola apertura pidió datos.
    pulsarCampana(montaje);
    expect(botonCampana(montaje.vista).getAttribute('aria-expanded')).toBe('false');
    expect(panel(montaje.vista)).toBeNull();
    pulsarCampana(montaje);
    expect(panelAbierto(montaje.vista).querySelectorAll('li')).toHaveLength(2);
    expect(montaje.http.match(URL_ALERTAS)).toHaveLength(0);

    // Nunca se marca una alerta como leída: no hay POST/PUT/PATCH/DELETE.
    expect(montaje.http.match((peticion) => peticion.method !== 'GET')).toHaveLength(0);
  });

  it('distingue el estado vacío de la carga y del error', async () => {
    const montaje = await montar(false);
    pulsarCampana(montaje);
    montaje.http.expectOne(URL_ALERTAS).flush(exito([]));
    await montaje.fixture.whenStable();
    montaje.fixture.detectChanges();

    const abierto = panelAbierto(montaje.vista);
    expect(sinEspacios(abierto)).toMatch(/no hay alertas/i);
    expect(abierto.querySelector('[role="status"]')?.textContent ?? '').not.toMatch(/cargando/i);
    expect(abierto.querySelectorAll('li')).toHaveLength(0);
  });

  it('muestra el error del servidor y reintenta con una nueva petición', async () => {
    const montaje = await montar(false);
    pulsarCampana(montaje);
    montaje.http
      .expectOne(URL_ALERTAS)
      .flush(fallo('No puedes ver las notificaciones.', 'sin_permiso'), { status: 403, statusText: 'Forbidden' });
    await montaje.fixture.whenStable();
    montaje.fixture.detectChanges();

    const conError = panelAbierto(montaje.vista);
    expect(sinEspacios(conError)).toContain('No puedes ver las notificaciones.');
    const reintentar = [...conError.querySelectorAll('button')].find((boton) =>
      /reintentar/i.test(nombreAccesible(boton)),
    );
    expect(reintentar, 'el error ofrece un botón para reintentar').toBeDefined();

    reintentar!.click();
    montaje.fixture.detectChanges();
    montaje.http.expectOne(URL_ALERTAS).flush(exito(ALERTAS));
    await montaje.fixture.whenStable();
    montaje.fixture.detectChanges();

    const abierto = panelAbierto(montaje.vista);
    expect(sinEspacios(abierto)).not.toContain('No puedes ver las notificaciones.');
    expect(abierto.querySelectorAll('li')).toHaveLength(2);
  });

  it('en demo conserva la insignia existente y muestra un estado de demostración sin HTTP', async () => {
    const montaje = await montar(true);

    expect(montaje.vista.querySelector('.campana b')?.textContent?.trim()).toBe('3');
    pulsarCampana(montaje);

    expect(montaje.vista.querySelector('.campana b')?.textContent?.trim()).toBe('3');
    expect(sinEspacios(panelAbierto(montaje.vista))).toMatch(/demostraci[óo]n|demo/i);
    expect(montaje.http.match(() => true)).toHaveLength(0);
  });
});
