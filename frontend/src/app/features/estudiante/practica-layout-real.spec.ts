/// <reference types="vitest/globals" />
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { PracticasApi } from '../practicas/practicas.api';
import { PracticaEstudianteHttp, type PracticaEstudiante } from './practica-estudiante.http';
import { PracticaLayoutReal } from './practica-layout-real';

@Component({ template: '<p class="hija">hija</p>' })
class Hija {}

const PRACTICA: PracticaEstudiante = {
  id: 1,
  estudiante_id: 7,
  tipo: 'laboral',
  subtipo: 'pasantia',
  estado: 'en_curso',
  horas_requeridas: 160,
  periodo: { id: 3, nombre: '2026-2027 S1', fecha_inicio: '2026-10-05', fecha_fin: '2027-02-26' },
  entidad: { id: 2, nombre: 'GAD Municipal de Loja' },
  tutor_academico: { id: 11, nombre: 'Roberto Paredes' },
  tutor_entidad: { id: 12, nombre: 'Ana Torres' },
  fecha_inicio_real: '2026-10-12',
};

/**
 * Marco real de «Mi práctica»: cabecera con la ficha de `GET /practicas/{id}/?vista=estudiante`
 * y pestañas que siempre llevan `?p=<id>`. Sin `?p=` no supone la práctica 1.
 */
describe('PracticaLayoutReal', () => {
  async function abrir(url: string, practica: (id: number) => Observable<PracticaEstudiante>, listar = () => of([PRACTICA])) {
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

  /** Texto de cada `<dd>` por su `<dt>`. */
  function datosDe(vista: HTMLElement): Record<string, string> {
    const pares = [...vista.querySelectorAll('.cabecera-datos dl > div')].map((d) => [
      d.querySelector('dt')?.textContent?.trim() ?? '',
      d.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    ]);
    return Object.fromEntries(pares);
  }

  it('la cabecera muestra la ficha ampliada del API y nada que el contrato no ofrece', async () => {
    const { vista, api } = await abrir('/estudiante/practica?p=1', () => of(PRACTICA));
    expect(api.practica).toHaveBeenCalledWith(1);
    expect(datosDe(vista)).toEqual({
      Tipo: 'Práctica laboral · Pasantía',
      Estado: 'En curso',
      'Horas requeridas': '160 h',
      'Entidad receptora': 'GAD Municipal de Loja',
      'Periodo académico': '2026-2027 S1 · 05/10/2026 – 26/02/2027',
      'Inicio real': '12/10/2026',
      'Tutor académico': 'Roberto Paredes',
      'Tutor de entidad': 'Ana Torres',
    });
    for (const ausente of ['Carrera', 'Semana', 'Rezagada', 'Al día']) {
      expect(vista.textContent, ausente).not.toContain(ausente);
    }
  });

  it('los campos opcionales en null se muestran como pendientes, sin inventar datos', async () => {
    const sinAsignar = { ...PRACTICA, entidad: null, tutor_academico: null, tutor_entidad: null, fecha_inicio_real: null };
    const { vista } = await abrir('/estudiante/practica?p=1', () => of(sinAsignar));
    const datos = datosDe(vista);
    expect(datos['Entidad receptora']).toBe('Sin asignar');
    expect(datos['Tutor académico']).toBe('Sin asignar');
    expect(datos['Tutor de entidad']).toBe('Sin asignar');
    expect(datos['Inicio real']).toBe('Sin registrar');
    expect(datos['Periodo académico']).toBe('2026-2027 S1 · 05/10/2026 – 26/02/2027');
  });

  it('la ayudantía de investigación se muestra con su etiqueta, no con el código', async () => {
    const { vista } = await abrir('/estudiante/practica?p=1', () => of({ ...PRACTICA, subtipo: 'ayudantia_investigacion' }));
    expect(datosDe(vista)['Tipo']).toBe('Práctica laboral · Ayudantía de investigación');
    expect(vista.textContent).not.toContain('ayudantia_investigacion');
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
    const { vista } = await abrir('/estudiante/practica?p=1', () => new Observable<PracticaEstudiante>());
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
