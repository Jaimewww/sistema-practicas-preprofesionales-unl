/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoDisponibleEstudiante } from './no-disponible';

describe('NoDisponibleEstudiante', () => {
  it('explica que los datos llegan con la ficha ampliada y enlaza a Mis prácticas', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(NoDisponibleEstudiante);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('app-aviso')?.getAttribute('role')).toBe('status');
    expect(el.textContent).toContain('ficha ampliada de la práctica');
    const a = el.querySelector('a')!;
    expect(a.textContent?.trim()).toBe('Mis prácticas');
    expect(a.getAttribute('href')).toBe('/estudiante/mis-practicas');
  });
});
