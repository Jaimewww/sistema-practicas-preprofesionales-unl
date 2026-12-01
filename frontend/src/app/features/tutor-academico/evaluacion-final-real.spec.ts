/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { EvaluacionFinalReal } from './evaluacion-final-real';
import {
  TutorAcademicoHttp,
  type EvaluacionFinalReal as EvaluacionFinalDto,
  type InformeDetalle,
  type PracticaResumenReal,
} from './tutor-academico.http';

const PRACTICA_LISTA: PracticaResumenReal = {
  id: 5,
  estudiante_id: 10,
  tipo: 'laboral',
  subtipo: 'practica',
  estado: 'en_revision_final',
  horas_requeridas: 160,
};

const INFORME_VALIDADO: InformeDetalle = {
  id: 3,
  version: 1,
  estado: 'validado',
  fecha: '2026-06-01T12:00:00Z',
  devolucion: null,
};

describe('EvaluacionFinalReal', () => {
  function montar(
    query: Record<string, string> = {},
    stub: Partial<Record<keyof TutorAcademicoHttp, unknown>> = {},
  ) {
    const query$ = new BehaviorSubject(convertToParamMap(query));
    const api = {
      practicas: vi.fn().mockReturnValue(of([PRACTICA_LISTA])),
      practica: vi.fn().mockReturnValue(of(PRACTICA_LISTA)),
      informe: vi.fn().mockReturnValue(of(INFORME_VALIDADO)),
      registrarEvaluacion: vi.fn(),
      ...stub,
    };

    TestBed.configureTestingModule({
      imports: [EvaluacionFinalReal],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: query$.asObservable() } },
        { provide: TutorAcademicoHttp, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(EvaluacionFinalReal);
    fixture.detectChanges();
    return { fixture, api, el: fixture.nativeElement as HTMLElement };
  }

  it('sin ?p= lista las prácticas reales del tutor desde GET /practicas/', () => {
    const { el, api } = montar();
    expect(api.practicas).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Práctica n.º 5');
    expect(el.textContent).toContain('Evaluar');
  });

  it('sin ?p= muestra estado vacío si el tutor no tiene prácticas', () => {
    const { el } = montar({}, { practicas: vi.fn().mockReturnValue(of([])) });
    expect(el.textContent).toContain('Sin prácticas asignadas');
  });

  it('con ?p= carga práctica e informe real y registra evaluación 201', () => {
    const respuesta: EvaluacionFinalDto = {
      id: 9,
      practica_id: 5,
      porcentaje: '85.50',
      resultado: 'aprobada',
      autor_id: 2,
      fecha: '2026-06-05T10:00:00Z',
    };
    const { fixture, el, api } = montar(
      { p: '5' },
      { registrarEvaluacion: vi.fn().mockReturnValue(of(respuesta)) },
    );

    expect(api.practica).toHaveBeenCalledWith(5);
    expect(api.informe).toHaveBeenCalledWith(5);
    expect(el.textContent).toContain('Evaluación final · Práctica n.º 5');
    expect(el.textContent).toContain('Validado');

    const boton = el.querySelector('button.boton') as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();

    expect(api.registrarEvaluacion).toHaveBeenCalledWith(5, 70);
    expect(el.textContent).toContain('Evaluación final registrada');
    expect(el.textContent).toContain('85.50 %');
    expect(boton.disabled).toBe(true);
  });

  it('trata 404 de informe-final como sin presentar sin romper la pantalla', () => {
    const { el } = montar(
      { p: '5' },
      { informe: vi.fn().mockReturnValue(throwError(() => new ApiError(404, 'no_encontrado', 'Sin informe.'))) },
    );
    expect(el.textContent).toContain('Sin presentar');
  });

  it('muestra el error real del servidor ante 409 falta_informe_externo', () => {
    const { fixture, el } = montar(
      { p: '5' },
      {
        registrarEvaluacion: vi
          .fn()
          .mockReturnValue(
            throwError(() => new ApiError(409, 'falta_informe_externo', 'Falta el informe del proyecto de vinculación.')),
          ),
      },
    );

    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();

    const alerta = el.querySelector('.resumen-error');
    expect(alerta?.textContent).toContain('Falta el informe del proyecto de vinculación.');
  });

  it('muestra los errores de campo ante 400 del servidor', () => {
    const { fixture, el } = montar(
      { p: '5' },
      {
        registrarEvaluacion: vi
          .fn()
          .mockReturnValue(
            throwError(() => new ApiError(400, 'validacion', 'Solicitud inválida.', { porcentaje: ['Admite como máximo dos decimales.'] })),
          ),
      },
    );

    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.resumen-error')?.textContent).toContain('Admite como máximo dos decimales.');
  });

  it('muestra error de pantalla si el API devuelve 404 para la práctica', () => {
    const { el } = montar(
      { p: '999' },
      { practica: vi.fn().mockReturnValue(throwError(() => new ApiError(404, 'no_encontrado', 'No existe.'))) },
    );
    expect(el.textContent).toContain('No existe.');
  });
});
