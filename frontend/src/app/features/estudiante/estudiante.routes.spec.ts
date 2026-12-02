/// <reference types="vitest/globals" />
import { Route } from '@angular/router';
import { NuevoReporte } from '../reportes/nuevo-reporte';
import { InformeFinal } from './informe-final';
import { InformeFinalReal } from './informe-final-real';
import { EstudianteApi } from './estudiante.api';
import { EstudianteMock } from './estudiante.mock';
import { MisPracticas } from './mis-practicas';
import { NoDisponibleEstudiante } from './no-disponible';
import { PracticaResumen } from './practica-resumen';
import { PracticaResumenReal } from './practica-resumen-real';
import { TableroEstudiante } from './tablero-estudiante';
import { MisPracticasReal } from './mis-practicas-real';
import { NuevoReporteReal } from './nuevo-reporte-real';
import { PlanActividades } from './plan-actividades';
import { PlanActividadesReal } from './plan-actividades-real';
import { PlanInformeHttp } from './plan-informe.http';
import { PracticaEstudianteHttp } from './practica-estudiante.http';
import { PracticaLayout } from './practica-layout';
import { PracticaLayoutReal } from './practica-layout-real';
import { PracticaPlan } from './practica-plan';
import { PracticaPlanReal } from './practica-plan-real';
import { PracticaReportes } from './practica-reportes';
import { PracticaReportesReal } from './practica-reportes-real';
import { ReporteSemana } from './reporte-semanal';
import { ReporteSemanalReal } from './reporte-semanal-real';
import { ReportesEstudianteHttp } from './reportes-estudiante.http';
import { rutasEstudiante } from './estudiante.routes';

function aplanar(rutas: Route[], prefijo = ''): Route[] {
  return rutas.flatMap((r) => {
    const ruta = [prefijo, r.path].filter(Boolean).join('/');
    return [{ ...r, path: ruta }, ...aplanar(r.children ?? [], ruta)];
  });
}

describe('Rutas del estudiante', () => {
  // Los `path`, títulos y migas no dependen del modo; se fija el simulado para no depender de `environment.useMock`.
  const hojas = aplanar(rutasEstudiante(true)).filter((r) => r.component);

  it('cumple el contrato de rutas', () => {
    expect(hojas.map((r) => r.path)).toEqual([
      '',
      'mis-practicas',
      'practica',
      'practica',
      'practica/plan',
      'practica/reportes',
      'plan',
      'reportes/nuevo',
      'reporte',
      'informe-final',
    ]);
  });

  it('cada pantalla fija su título y sus migas', () => {
    for (const ruta of hojas.filter((r) => r.path !== 'practica' || r.title)) {
      if (!ruta.data) continue;
      expect(ruta.data['titulo'], ruta.path).toBeTruthy();
      expect(ruta.data['migas'], ruta.path).toBeInstanceOf(Array);
    }
    expect(hojas.find((r) => r.path === '')?.data?.['foto']).toBe(true);
  });

  it('provee EstudianteMock solo en modo simulado', () => {
    expect(rutasEstudiante(true)[0].providers).toEqual([{ provide: EstudianteApi, useClass: EstudianteMock }]);
    expect(rutasEstudiante(false)[0].providers ?? []).toEqual([]);
  });
});

/**
 * El modo real no toca los `path`: solo cambia el componente de las tres pantallas que ya
 * tienen variante real y les provee `PlanInformeHttp`. Las demás entradas quedan iguales.
 */
describe('Rutas del estudiante según environment.useMock', () => {
  const demo = aplanar(rutasEstudiante(true)).filter((r) => r.component);
  const real = aplanar(rutasEstudiante(false)).filter((r) => r.component);
  const ruta = (rutas: Route[], path: string): Route | undefined =>
    rutas.find((r) => r.path === path);
  const PLAN = ['plan', 'practica/plan', 'informe-final'];
  const REPORTES = ['practica/reportes', 'reporte', 'reportes/nuevo'];
  const CON_REAL = [...PLAN, ...REPORTES, 'mis-practicas', ''];
  /** El marco de la práctica es la primera hoja `practica`; la segunda es su resumen. */
  const marco = (rutas: Route[]): Route | undefined => rutas.find((r) => r.path === 'practica' && r.children);

  it('el modo real conserva exactamente las mismas rutas que el simulado', () => {
    expect(real.map((r) => r.path)).toEqual(demo.map((r) => r.path));
  });

  it('en modo real las tres pantallas usan su componente real y proveen el adaptador del API', () => {
    expect(ruta(real, 'plan')?.component).toBe(PlanActividadesReal);
    expect(ruta(real, 'practica/plan')?.component).toBe(PracticaPlanReal);
    expect(ruta(real, 'informe-final')?.component).toBe(InformeFinalReal);
    for (const path of PLAN) {
      expect(ruta(real, path)?.providers, path).toEqual([PlanInformeHttp]);
    }
  });

  it('en modo simulado se conservan los componentes de demostración, sin proveer el adaptador real', () => {
    expect(ruta(demo, 'plan')?.component).toBe(PlanActividades);
    expect(ruta(demo, 'practica/plan')?.component).toBe(PracticaPlan);
    expect(ruta(demo, 'informe-final')?.component).toBe(InformeFinal);
    for (const path of PLAN) {
      expect(ruta(demo, path)?.providers ?? [], path).toEqual([]);
    }
  });

  it('en modo real los reportes semanales usan sus pantallas reales con ReportesEstudianteHttp', () => {
    expect(ruta(real, 'practica/reportes')?.component).toBe(PracticaReportesReal);
    expect(ruta(real, 'reporte')?.component).toBe(ReporteSemanalReal);
    expect(ruta(real, 'reportes/nuevo')?.component).toBe(NuevoReporteReal);
    for (const path of REPORTES) {
      expect(ruta(real, path)?.providers, path).toEqual([ReportesEstudianteHttp]);
    }
  });

  it('en modo simulado los reportes semanales conservan sus pantallas de demostración', () => {
    expect(ruta(demo, 'practica/reportes')?.component).toBe(PracticaReportes);
    expect(ruta(demo, 'reporte')?.component).toBe(ReporteSemana);
    expect(ruta(demo, 'reportes/nuevo')?.component).toBe(NuevoReporte);
    for (const path of REPORTES) {
      expect(ruta(demo, path)?.providers ?? [], path).toEqual([]);
    }
  });

  it('Mis prácticas usa en real la lista del API y en simulado la del prototipo', () => {
    expect(ruta(real, 'mis-practicas')?.component).toBe(MisPracticasReal);
    expect(ruta(demo, 'mis-practicas')?.component).toBe(MisPracticas);
  });

  it('el marco de la práctica usa en real la cabecera del API con su adaptador', () => {
    expect(marco(real)?.component).toBe(PracticaLayoutReal);
    expect(marco(real)?.providers).toEqual([PracticaEstudianteHttp]);
    expect(marco(demo)?.component).toBe(PracticaLayout);
    expect(marco(demo)?.providers ?? []).toEqual([]);
  });

  it('el tablero es NoDisponibleEstudiante en real y conserva el prototipo en simulado', () => {
    expect(ruta(real, '')?.component).toBe(NoDisponibleEstudiante);
    expect(ruta(demo, '')?.component).toBe(TableroEstudiante);
  });

  it('el resumen usa en real las horas y reportes del API y en simulado el prototipo', () => {
    const resumen = (rutas: Route[]) => rutas.find((r) => r.path === 'practica' && !r.children);
    expect(resumen(real)?.component).toBe(PracticaResumenReal);
    expect(resumen(real)?.providers).toEqual([ReportesEstudianteHttp]);
    expect(resumen(demo)?.component).toBe(PracticaResumen);
    expect(resumen(demo)?.providers ?? []).toEqual([]);
  });

  it('en modo real ninguna pantalla es del prototipo que inyecta EstudianteApi', () => {
    const prototipo = [TableroEstudiante, MisPracticas, PracticaLayout, PracticaResumen, PracticaPlan, PracticaReportes, PlanActividades, ReporteSemana, InformeFinal, NuevoReporte];
    for (const r of real) expect(prototipo, r.path).not.toContain(r.component);
  });

  it('las demás pantallas del estudiante no cambian de componente entre modos', () => {
    const otrasDemo = demo.filter((r) => !CON_REAL.includes(r.path ?? '') && r.path !== 'practica');
    const otrasReal = real.filter((r) => !CON_REAL.includes(r.path ?? '') && r.path !== 'practica');
    expect(otrasReal.map((r) => r.path)).toEqual(otrasDemo.map((r) => r.path));
    expect(otrasReal.map((r) => r.component)).toEqual(otrasDemo.map((r) => r.component));
  });
});
