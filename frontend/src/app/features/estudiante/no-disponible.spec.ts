/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoDisponibleEstudiante } from './no-disponible';

describe('NoDisponibleEstudiante', () => {
  it('explica que la semana actual y el rezago no están en el API y enlaza a Mis prácticas', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(NoDisponibleEstudiante);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('app-aviso')?.getAttribute('role')).toBe('status');
    expect(el.textContent).toContain('la semana actual y el rezago de la práctica aún no los ofrece el API');
    const a = el.querySelector('a')!;
    expect(a.textContent?.trim()).toBe('Mis prácticas');
    expect(a.getAttribute('href')).toBe('/estudiante/mis-practicas');
  });
});
