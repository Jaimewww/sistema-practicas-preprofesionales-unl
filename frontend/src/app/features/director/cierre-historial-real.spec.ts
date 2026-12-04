import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, Subject } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { CierreHistorialReal } from './cierre-historial-real';
import { DirectorHistorialHttp, type HistorialEvento } from './director-historial.http';
import { textoDe } from './pruebas';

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
  {
    estado_anterior: 'asignada',
    estado_anterior_display: 'Asignada',
    estado_nuevo: 'en_curso',
    estado_nuevo_display: 'En curso',
    autor: 'Director Test',
    fecha: '2026-04-10T10:30:00Z',
    motivo: 'Inicio autorizado',
  },
];

describe('CierreHistorialReal', () => {
  let respuesta: Subject<HistorialEvento[]>;
  let fixture: ComponentFixture<CierreHistorialReal>;

  beforeEach(() => {
    respuesta = new Subject<HistorialEvento[]>();
    const ruta = convertToParamMap({ p: '1' });
    TestBed.configureTestingModule({
      imports: [CierreHistorialReal],
      providers: [
        { provide: DirectorHistorialHttp, useValue: { listar: () => respuesta.asObservable() } },
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(ruta), snapshot: { queryParamMap: ruta } },
        },
      ],
    });
    fixture = TestBed.createComponent(CierreHistorialReal);
    fixture.detectChanges();
  });

  it('muestra los eventos del API sin usar datos del mock', () => {
    respuesta.next(eventos);
    fixture.detectChanges();
    const vista = fixture.nativeElement as HTMLElement;

    expect(textoDe(vista)).toContain('Historial de la práctica #1');
    const filas = [...vista.querySelectorAll('tbody tr')].map((fila) => textoDe(fila).trim());
    expect(filas).toEqual([
      '— Asignada Coordinador Test 06/04/2026 —',
      'Asignada En curso Director Test 10/04/2026 Inicio autorizado',
    ]);
    expect(textoDe(vista)).not.toContain('CORDOVA VAZQUEZ');
    expect(vista.querySelectorAll('ol li')).toHaveLength(2);
    expect(vista.querySelectorAll('button, input, select, textarea, form')).toHaveLength(0);
  });

  it('muestra el estado vacío cuando el API devuelve una lista vacía', () => {
    respuesta.next([]);
    fixture.detectChanges();

    expect(textoDe(fixture.nativeElement)).toContain('Sin datos');
  });

  it('muestra el error real del API sin caer al mock', () => {
    respuesta.error(new ApiError(404, 'no_encontrado', 'No encontrado.'));
    fixture.detectChanges();

    expect(textoDe(fixture.nativeElement)).toContain('No encontrado.');
  });
});
