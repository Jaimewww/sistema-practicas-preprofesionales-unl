/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoDisponible } from './no-disponible';

describe('NoDisponible', () => {
  it('avisa y enlaza a pendientes', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(NoDisponible);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Esta pantalla todavía no está disponible con datos reales en este corte.');
    const a = el.querySelector('a')!;
    expect(a.textContent).toContain('Pendientes de revisión');
    expect(a.getAttribute('href')).toBe('/tutor-academico/pendientes');
  });
});
