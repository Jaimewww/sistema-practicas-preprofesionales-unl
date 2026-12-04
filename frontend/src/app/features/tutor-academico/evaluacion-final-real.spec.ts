/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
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

const PRACTICA_B: PracticaResumenReal = {
  id: 8,
  estudiante_id: 22,
  tipo: 'comunitaria',
  subtipo: 'vinculacion',
  estado: 'en_revision_final',
  horas_requeridas: 96,
};

const PRACTICA_EN_CURSO: PracticaResumenReal = {
  id: 6,
  estudiante_id: 11,
  tipo: 'laboral',
  subtipo: 'practica',
  estado: 'en_curso',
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
    return { fixture, api, query$, el: fixture.nativeElement as HTMLElement };
  }

  function escribirPorcentaje(el: HTMLElement, valor: string): HTMLInputElement {
    const input = el.querySelector('input[type="text"]') as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    input.dispatchEvent(new Event('blur'));
    return input;
  }

  it('sin ?p= lista las prácticas reales del tutor y solo muestra «Evaluar» si están en revisión final', () => {
    const { el, api } = montar({}, { practicas: vi.fn().mockReturnValue(of([PRACTICA_LISTA, PRACTICA_EN_CURSO])) });
    expect(api.practicas).toHaveBeenCalledTimes(1);
    const filas = [...el.querySelectorAll('tbody tr')] as HTMLElement[];
    expect(filas).toHaveLength(2);
    expect(filas[0].textContent).toContain('Práctica n.º 5');
    expect(filas[0].querySelector('a.vinculo')?.textContent).toContain('Evaluar');
    expect(filas[1].textContent).toContain('Práctica n.º 6');
    expect(filas[1].querySelector('a.vinculo')).toBeNull();
    expect(filas[1].textContent).toContain('No disponible');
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

    expect(api.registrarEvaluacion).toHaveBeenCalledWith(5, '70.00');
    expect(el.textContent).toContain('Evaluación final registrada');
    expect(el.textContent).toContain('85.50 %');
    expect(boton.disabled).toBe(true);
  });

  it('deshabilita Guardar cuando la práctica no está en revisión final', () => {
    const { fixture, el, api } = montar({ p: '6' }, { practica: vi.fn().mockReturnValue(of(PRACTICA_EN_CURSO)) });
    const boton = el.querySelector('button.boton') as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    boton.click();
    fixture.detectChanges();
    expect(api.registrarEvaluacion).not.toHaveBeenCalled();
  });

  it('no convierte campo vacío en 0 ni dispara POST al guardar', () => {
    const { fixture, el, api } = montar({ p: '5' });
    const input = escribirPorcentaje(el, '');
    fixture.detectChanges();

    expect(input.value).toBe('');
    const resultado = el.querySelector('.resultado')?.textContent ?? '';
    expect(resultado).toContain('Por definir');
    expect(resultado).not.toContain('0.00 %');
    expect(resultado).not.toContain('No aprobada');

    const boton = el.querySelector('button.boton') as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();

    expect(api.registrarEvaluacion).not.toHaveBeenCalled();
    expect(el.querySelector('.resumen-error')?.textContent).toContain('obligatorio');
  });

  it('rechaza valores fuera de rango o con más de dos decimales sin disparar POST', () => {
    const { fixture, el, api } = montar({ p: '5' });

    escribirPorcentaje(el, '70.123');
    fixture.detectChanges();
    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.registrarEvaluacion).not.toHaveBeenCalled();
    expect(el.querySelector('.resumen-error')?.textContent).toContain('hasta dos decimales');

    escribirPorcentaje(el, '100.01');
    fixture.detectChanges();
    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.registrarEvaluacion).not.toHaveBeenCalled();
    expect(el.querySelector('.resumen-error')?.textContent).toContain('entre 0 y 100');
  });

  it('usa el mismo valor para vista previa y POST en frontera 69.99 y 70.00', () => {
    const respNoAprobada: EvaluacionFinalDto = {
      id: 10,
      practica_id: 5,
      porcentaje: '69.99',
      resultado: 'no_aprobada',
      autor_id: 2,
      fecha: '2026-06-05T10:00:00Z',
    };
    const { fixture, el, api, query$ } = montar(
      { p: '5' },
      {
        practica: vi.fn((id: number) => of(id === 5 ? PRACTICA_LISTA : PRACTICA_B)),
        registrarEvaluacion: vi.fn().mockReturnValue(of(respNoAprobada)),
      },
    );

    escribirPorcentaje(el, '69.99');
    fixture.detectChanges();
    expect(el.textContent).toContain('No aprobada');
    expect(el.textContent).toContain('69.99 %');

    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.registrarEvaluacion).toHaveBeenCalledWith(5, '69.99');

    query$.next(convertToParamMap({ p: '8' }));
    fixture.detectChanges();

    escribirPorcentaje(el, '70.00');
    fixture.detectChanges();
    expect(el.textContent).toContain('Aprobada');
    expect(el.textContent).toContain('70.00 %');

    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.registrarEvaluacion).toHaveBeenCalledWith(8, '70.00');
  });

  it('A→B con respuestas GET fuera de orden: ignora la ficha tardía de A y conserva B', () => {
    const practicaA$ = new Subject<PracticaResumenReal>();
    const informeA$ = new Subject<InformeDetalle>();
    const practicaB$ = new Subject<PracticaResumenReal>();
    const informeB$ = new Subject<InformeDetalle>();

    const { fixture, el, query$ } = montar(
      { p: '5' },
      {
        practica: vi.fn((id: number) => (id === 5 ? practicaA$.asObservable() : practicaB$.asObservable())),
        informe: vi.fn((id: number) => (id === 5 ? informeA$.asObservable() : informeB$.asObservable())),
      },
    );

    // Cambia a B antes de que llegue A
    query$.next(convertToParamMap({ p: '8' }));
    fixture.detectChanges();

    // Responde B primero
    practicaB$.next(PRACTICA_B);
    practicaB$.complete();
    informeB$.next(INFORME_VALIDADO);
    informeB$.complete();
    fixture.detectChanges();
    expect(el.textContent).toContain('Evaluación final · Práctica n.º 8');

    // Llega tarde A
    practicaA$.next(PRACTICA_LISTA);
    practicaA$.complete();
    informeA$.next(INFORME_VALIDADO);
    informeA$.complete();
    fixture.detectChanges();

    expect(el.textContent).toContain('Evaluación final · Práctica n.º 8');
    expect(el.textContent).not.toContain('Evaluación final · Práctica n.º 5');
  });

  it('mantiene el POST de A sin bloquear el guardado de B ni mezclar sus resultados', () => {
    const postA$ = new Subject<EvaluacionFinalDto>();
    const postB$ = new Subject<EvaluacionFinalDto>();
    const { fixture, api, el, query$ } = montar(
      { p: '5' },
      {
        practica: vi.fn((id: number) => of(id === 5 ? PRACTICA_LISTA : PRACTICA_B)),
        registrarEvaluacion: vi.fn((id: number) => (id === 5 ? postA$ : postB$).asObservable()),
      },
    );

    // Dispara POST sobre A (queda en vuelo)
    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.detectChanges();

    // Cambia a B mientras el POST de A sigue en vuelo
    query$.next(convertToParamMap({ p: '8' }));
    fixture.detectChanges();
    expect(el.textContent).toContain('Evaluación final · Práctica n.º 8');

    expect(postA$.observed).toBe(true);
    const guardarB = el.querySelector('button.boton') as HTMLButtonElement;
    expect(guardarB.disabled).toBe(false);
    expect(guardarB.textContent).toContain('Guardar evaluación');
    guardarB.click();
    fixture.detectChanges();
    expect(api.registrarEvaluacion).toHaveBeenCalledWith(8, '70.00');
    expect(postA$.observed && postB$.observed).toBe(true);

    // Llega la respuesta 201 del POST de A
    postA$.next({
      id: 99,
      practica_id: 5,
      porcentaje: '70.00',
      resultado: 'aprobada',
      autor_id: 2,
      fecha: '2026-06-05T10:00:00Z',
    });
    postA$.complete();
    fixture.detectChanges();

    const inputB = el.querySelector('input[type="text"]') as HTMLInputElement;
    const botonB = el.querySelector('button.boton') as HTMLButtonElement;
    expect(el.textContent).toContain('Evaluación final · Práctica n.º 8');
    expect(el.textContent).not.toContain('Evaluación final registrada');
    expect(inputB.disabled).toBe(false);
    expect(botonB.disabled).toBe(true);
    expect(botonB.textContent).toContain('Guardando');
    postB$.complete();
    fixture.detectChanges();
    expect(botonB.disabled).toBe(false);
  });

  it('deja que el guardado termine al salir de la pantalla', () => {
    const post$ = new Subject<EvaluacionFinalDto>();
    const { fixture, el } = montar(
      { p: '5' },
      { registrarEvaluacion: vi.fn(() => post$.asObservable()) },
    );

    (el.querySelector('button.boton') as HTMLButtonElement).click();
    fixture.destroy();
    expect(post$.observed).toBe(true);
    expect(() => post$.error(new ApiError(409, 'falta_informe_externo', 'Falta informe.'))).not.toThrow();
    expect(post$.observed).toBe(false);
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
