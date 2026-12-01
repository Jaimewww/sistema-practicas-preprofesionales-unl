/// <reference types="vitest/globals" />
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import type { Practica } from '../practicas/practica.model';
import { PracticasApi } from '../practicas/practicas.api';
import { PracticaEstudianteHttp } from './practica-estudiante.http';
import { PracticaLayoutReal } from './practica-layout-real';

@Component({ template: '<p class="hija">hija</p>' })
class Hija {}

const PRACTICA: Practica = { id: 1, estudiante_id: 7, tipo: 'laboral', subtipo: 'pasantia', estado: 'en_curso', horas_requeridas: 160 };

/**
 * Marco real de «Mi práctica»: cabecera parcial con `GET /practicas/{id}/` (tipo, estado y horas
 * requeridas) y pestañas que siempre llevan `?p=<id>`. Sin `?p=` no supone la práctica 1.
 */
describe('PracticaLayoutReal', () => {
  async function abrir(url: string, practica: (id: number) => Observable<Practica>, listar = () => of([PRACTICA])) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'estudiante/practica',
            component: PracticaLayoutReal,
            children: [
              { path: '', component: Hija },
              { path: 'plan', component: Hija },
              { path: 'reportes', component: Hija },
            ],
          },
        ]),
        { provide: PracticaEstudianteHttp, useValue: { practica: vi.fn(practica) } },
        { provide: PracticasApi, useValue: { listar } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    harness.detectChanges();
    return { harness, vista: harness.fixture.nativeElement as HTMLElement, api: TestBed.inject(PracticaEstudianteHttp) };
  }

  it('la cabecera muestra solo tipo/subtipo, estado y horas requeridas del API', async () => {
    const { vista, api } = await abrir('/estudiante/practica?p=1', () => of(PRACTICA));
    expect(api.practica).toHaveBeenCalledWith(1);
    const datos = vista.querySelector('.cabecera-datos')!;
    const etiquetas = [...datos.querySelectorAll('dt')].map((dt) => dt.textContent?.trim());
    expect(etiquetas).toEqual(['Tipo', 'Estado', 'Horas requeridas']);
    expect(datos.textContent).toContain('Práctica laboral · Pasantía');
    expect(datos.textContent).toContain('En curso');
    expect(datos.textContent).toContain('160');
    for (const ausente of ['Entidad receptora', 'Periodo académico', 'Tutor académico', 'Carrera', 'Rezagada', 'Al día']) {
      expect(vista.textContent, ausente).not.toContain(ausente);
    }
  });

  it('las pestañas llevan siempre ?p=<id> y la activa coincide también con ?p=1', async () => {
    const { harness, vista } = await abrir('/estudiante/practica?p=1', () => of(PRACTICA));
    const enlaces = [...vista.querySelectorAll('app-pestanas a')].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual([
      '/estudiante/practica?p=1',
      '/estudiante/practica/plan?p=1',
      '/estudiante/practica/reportes?p=1',
      '/estudiante/informe-final?p=1',
    ]);
    expect(vista.querySelector('app-pestanas a.activa')?.textContent?.trim()).toBe('Resumen');
    expect(vista.querySelector('app-pestanas a[aria-current="page"]')?.textContent?.trim()).toBe('Resumen');

    await harness.navigateByUrl('/estudiante/practica/plan?p=1');
    harness.detectChanges();
    expect(vista.querySelector('app-pestanas a.activa')?.textContent?.trim()).toBe('Plan');
    expect(vista.querySelector('.hija')).not.toBeNull();
  });

  it('un error del API se muestra sin inventar la cabecera y deja las pestañas y la sección', async () => {
    const { vista } = await abrir('/estudiante/practica/plan?p=9', () =>
      throwError(() => new ApiError(404, 'no_encontrado', 'No encontrado.')),
    );
    expect(vista.textContent).toContain('No encontrado.');
    expect(vista.querySelector('.cabecera-datos')).toBeNull();
    expect(vista.querySelector('app-pestanas a.activa')?.getAttribute('href')).toBe('/estudiante/practica/plan?p=9');
    expect(vista.querySelector('.hija')).not.toBeNull();
  });

  it('si cambia ?p= en la misma ruta, pide la práctica nueva y las pestañas la siguen', async () => {
    const { harness, vista, api } = await abrir('/estudiante/practica?p=1', (id) => of({ ...PRACTICA, id, horas_requeridas: id === 2 ? 240 : 160 }));
    await harness.navigateByUrl('/estudiante/practica?p=2');
    harness.detectChanges();
    expect(api.practica).toHaveBeenLastCalledWith(2);
    expect(vista.querySelector('.cabecera-datos')?.textContent).toContain('240');
    expect(vista.querySelector('app-pestanas a')?.getAttribute('href')).toBe('/estudiante/practica?p=2');
  });

  it('mientras carga lo anuncia', async () => {
    const { vista } = await abrir('/estudiante/practica?p=1', () => new Observable<Practica>());
    expect(vista.textContent).toContain('Cargando');
  });

  it('sin ?p= no pide ninguna práctica y lista las visibles para elegir', async () => {
    const { vista, api } = await abrir('/estudiante/practica', () => of(PRACTICA));
    expect(api.practica).not.toHaveBeenCalled();
    expect(vista.querySelector('app-pestanas')).toBeNull();
    expect(vista.querySelector('.hija')).toBeNull();
    expect(vista.textContent).toContain('Elija la práctica');
    expect(vista.querySelector('a.boton')?.getAttribute('href')).toBe('/estudiante/practica?p=1');
  });

  for (const seccion of ['plan', 'reportes']) {
    it(`un enlace directo a ${seccion} sin ?p= también lista las prácticas para elegir`, async () => {
      const { vista, api } = await abrir(`/estudiante/practica/${seccion}`, () => of(PRACTICA));
      expect(api.practica).not.toHaveBeenCalled();
      expect(vista.querySelector('.hija')).toBeNull();
      expect(vista.textContent).toContain('Elija la práctica');
    });
  }
});
