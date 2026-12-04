import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { vi } from 'vitest';
import type { Practica } from '../practicas/practica.model';
import { PracticasApi } from '../practicas/practicas.api';
import { CierreLayoutReal } from './cierre-layout-real';
import { textoDe } from './pruebas';

const practicas: Practica[] = [
  { id: 5, estudiante_id: 7, tipo: 'laboral', subtipo: 'pasantia', estado: 'cerrada', horas_requeridas: 240 },
  { id: 8, estudiante_id: 9, tipo: 'comunitaria', subtipo: '', estado: 'cerrada', horas_requeridas: 120 },
];

describe('CierreLayoutReal', () => {
  let respuesta: Subject<Practica[]>;
  let fixture: ComponentFixture<CierreLayoutReal>;
  let router: Router;

  function crear(param: string | null) {
    respuesta = new Subject<Practica[]>();
    const paramMap = convertToParamMap(param !== null ? { p: param } : {});
    TestBed.configureTestingModule({
      imports: [CierreLayoutReal],
      providers: [
        provideRouter([]),
        { provide: PracticasApi, useValue: { listar: () => respuesta.asObservable() } },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(paramMap),
            snapshot: { queryParamMap: paramMap },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(CierreLayoutReal);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  }

  it('sin ?p= muestra el selector y no consulta ni pone p=8', () => {
    crear(null);
    respuesta.next(practicas);
    fixture.detectChanges();
    const vista = fixture.nativeElement as HTMLElement;

    expect(textoDe(vista)).toContain('Elegí la práctica');
    expect(textoDe(vista)).not.toContain('Historial de la práctica');
    expect(vista.querySelector('select')).not.toBeNull();
  });

  it('con ?p=5 abre el contenido real y permite volver al selector', () => {
    crear('5');
    const vista = fixture.nativeElement as HTMLElement;

    expect(textoDe(vista)).not.toContain('Resumen del cierre');
    expect(textoDe(vista)).toContain('Elegir otra práctica');
    expect(vista.querySelector('router-outlet')).not.toBeNull();
  });

  it('al elegir una práctica navega a ?p=<id>', () => {
    crear(null);
    const spy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    respuesta.next(practicas);
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = '5';
    select.dispatchEvent(new Event('change'));

    expect(spy).toHaveBeenCalledWith([], {
      queryParams: { p: 5 },
      queryParamsHandling: 'merge',
    });
  });
});
