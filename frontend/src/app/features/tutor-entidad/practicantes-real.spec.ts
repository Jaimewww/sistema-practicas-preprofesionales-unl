/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { PracticantesReal } from './practicantes-real';
import { textoLegible } from './pruebas';
import { TutorEntidadHttp, type PracticaEntidad } from './tutor-entidad.http';

const P: PracticaEntidad[] = [{ id: 3, estudiante_id: 1, tipo: 'laboral', subtipo: 'ayudantia_docencia', estado: 'en_curso', horas_requeridas: 240 }];

function montar(practicas: () => unknown) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: TutorEntidadHttp, useValue: { practicas } }] });
  const f = TestBed.createComponent(PracticantesReal);
  f.detectChanges();
  return f;
}

describe('PracticantesReal', () => {
  it('muestra cargando', () => {
    expect(textoLegible(montar(() => new Subject()).nativeElement)).toContain('Cargando…');
  });

  it('muestra el vacío', () => {
    expect(textoLegible(montar(() => of([])).nativeElement)).toContain('Todavía no tiene practicantes asignados.');
  });

  it('error con Reintentar que vuelve a pedir', () => {
    const practicas = vi.fn().mockReturnValueOnce(throwError(() => new ApiError(0, 'sin_conexion', 'Sin conexión.'))).mockReturnValue(of(P));
    const f = montar(practicas);
    expect(textoLegible(f.nativeElement)).toContain('Sin conexión.');
    (f.nativeElement.querySelector('button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(practicas).toHaveBeenCalledTimes(2);
    expect(textoLegible(f.nativeElement)).toContain('Práctica n.º 3');
  });

  it('traduce todos los estados reales de la práctica y no muestra códigos crudos', () => {
    const lista: PracticaEntidad[] = ['asignada', 'en_curso', 'en_revision_final', 'cerrada', 'suspendida', 'cancelada'].map((estado, i) => ({
      id: i + 1, estudiante_id: 1, tipo: 'laboral', subtipo: 'pasantia', estado, horas_requeridas: 160,
    }));
    const t = textoLegible(montar(() => of(lista)).nativeElement);
    for (const texto of ['Asignada', 'En curso', 'En revisión final', 'Cerrada', 'Suspendida', 'Cancelada']) expect(t).toContain(texto);
    expect(t).not.toMatch(/en_revision_final|en_curso|suspendida|cancelada/);
    expect(t).toContain('Laboral · Pasantía');
  });

  it('lista las prácticas con enlace a sus reportes y sin filtros inventados', () => {
    const f = montar(() => of(P));
    const t = textoLegible(f.nativeElement);
    expect(t).toContain('Práctica n.º 3');
    expect(t).toContain('Laboral · Ayudantía de docencia');
    expect(t).not.toContain('ayudantia_docencia');
    expect(t).toContain('En curso');
    expect(t).toContain('240 h');
    expect(f.nativeElement.querySelector('a.vinculo')?.getAttribute('href')).toBe('/tutor-entidad/reportes-por-confirmar?p=3');
    expect(f.nativeElement.querySelector('select, input')).toBeNull();
  });
});
