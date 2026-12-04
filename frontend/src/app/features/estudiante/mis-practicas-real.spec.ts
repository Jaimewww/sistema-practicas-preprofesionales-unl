/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import type { Practica } from '../practicas/practica.model';
import { PracticasApi } from '../practicas/practicas.api';
import { MisPracticasReal } from './mis-practicas-real';

const PRACTICAS_REALES: Practica[] = [
  { id: 1, estudiante_id: 7, tipo: 'laboral', subtipo: 'pasantia', estado: 'en_curso', horas_requeridas: 160 },
  { id: 4, estudiante_id: 7, tipo: 'comunitaria', subtipo: '', estado: 'asignada', horas_requeridas: 96 },
];

/** Mis prácticas real: solo pinta lo que devuelve `GET /practicas/` (sin `EstudianteApi`). */
describe('MisPracticasReal', () => {
  function montar(listar: () => Observable<Practica[]>) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: PracticasApi, useValue: { listar } }],
    });
    const f = TestBed.createComponent(MisPracticasReal);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('lista cada práctica con tipo/subtipo, estado y horas requeridas y enlaza con ?p=', () => {
    const el = montar(() => of(PRACTICAS_REALES));
    const tarjetas = [...el.querySelectorAll('app-tarjeta')] as HTMLElement[];
    expect(tarjetas.map((t) => t.querySelector('h3')?.textContent?.trim())).toEqual([
      'Práctica laboral · Pasantía',
      'Práctica comunitaria',
    ]);
    expect(tarjetas[0].textContent).toContain('En curso');
    expect(tarjetas[0].textContent).toContain('160 h requeridas');
    expect(tarjetas[1].textContent).toContain('Asignada');
    expect(tarjetas[1].textContent).toContain('96 h requeridas');
    const enlaces = [...el.querySelectorAll('a.boton')].map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/estudiante/practica?p=1', '/estudiante/practica?p=4']);
  });

  it('mientras carga lo anuncia', () => {
    const el = montar(() => new Observable<Practica[]>());
    expect(el.textContent).toContain('Cargando');
  });

  it('sin prácticas muestra el vacío', () => {
    const el = montar(() => of([]));
    expect(el.textContent).toContain('Aún no tiene prácticas');
    expect(el.querySelector('a.boton')).toBeNull();
  });

  it('un error del API se muestra sin inventar datos', () => {
    const el = montar(() => throwError(() => new ApiError(0, 'red', 'No se pudo conectar con el servidor.')));
    expect(el.textContent).toContain('No se pudo conectar con el servidor.');
    expect(el.querySelector('app-tarjeta')).toBeNull();
  });
});
