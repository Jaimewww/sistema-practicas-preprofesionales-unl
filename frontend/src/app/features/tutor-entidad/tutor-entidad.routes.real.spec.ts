/// <reference types="vitest/globals" />
import type { Route } from '@angular/router';
import { ConfirmarReporteReal } from './confirmar-reporte-real';
import { NoDisponible } from './no-disponible';
import { PracticantesReal } from './practicantes-real';
import { ReportesPorConfirmarReal } from './reportes-por-confirmar-real';
import { TutorEntidadHttp } from './tutor-entidad.http';
import { TutorEntidadMock } from './tutor-entidad.mock';
import { rutasTutorEntidad } from './tutor-entidad.routes';

const hijas = (useMock: boolean): Route[] => rutasTutorEntidad(useMock)[0].children ?? [];

/** Recorre el árbol de rutas y junta todo lo que aparece en `providers`. */
function providersDe(rutas: Route[]): unknown[] {
  return rutas.flatMap((r) => [...((r.providers as unknown[]) ?? []), ...providersDe(r.children ?? [])]);
}

describe('rutasTutorEntidad(false) (datos reales)', () => {
  it('tiene las mismas rutas, títulos y datos que el demo', () => {
    const forma = (rs: Route[]) => rs.map((r) => ({ path: r.path, title: r.title, data: r.data }));
    expect(forma(hijas(false))).toEqual(forma(hijas(true)));
  });

  it('solo provee el adaptador HTTP y TutorEntidadMock no aparece en ningún provider', () => {
    const provs = providersDe(rutasTutorEntidad(false));
    expect(provs).toEqual([TutorEntidadHttp]);
    expect(JSON.stringify(provs.map(String))).not.toContain('TutorEntidadMock');
    expect(provs).not.toContain(TutorEntidadMock);
  });

  it('usa las pantallas reales y NoDisponible donde no hay API', () => {
    const c = Object.fromEntries(hijas(false).map((r) => [r.path, r.component]));
    expect(c['']).toBe(NoDisponible);
    expect(c['practicantes']).toBe(PracticantesReal);
    expect(c['reportes-por-confirmar']).toBe(ReportesPorConfirmarReal);
    expect(c['confirmar-reporte']).toBe(ConfirmarReporteReal);
    expect(c['informe-externo']).toBe(NoDisponible);
    expect(c['incumplimiento']).toBe(NoDisponible);
  });

  it('el tablero conserva la foto', () => {
    expect((hijas(false)[0].data as { foto?: boolean }).foto).toBe(true);
  });
});

describe('rutasTutorEntidad(true) (demo)', () => {
  it('sigue proveyendo el mock y ninguna pantalla real', () => {
    expect(providersDe(rutasTutorEntidad(true))).toHaveLength(1);
    const reales = [NoDisponible, PracticantesReal, ReportesPorConfirmarReal, ConfirmarReporteReal];
    for (const r of hijas(true)) expect(reales).not.toContain(r.component);
  });
});
