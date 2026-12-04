/// <reference types="vitest/globals" />
import { Route } from '@angular/router';
import { TutorAcademicoApi } from './tutor-academico.api';
import { TutorAcademicoMock } from './tutor-academico.mock';
import { EvaluacionFinalReal } from './evaluacion-final-real';
import { NoDisponible } from './no-disponible';
import { PendientesReal } from './pendientes-real';
import { RevisarInformeReal } from './revisar-informe-real';
import { RevisarReporteReal } from './revisar-reporte-real';
import { TutorAcademicoHttp } from './tutor-academico.http';
import { RUTAS_TUTOR_ACADEMICO, rutasTutorAcademico } from './tutor-academico.routes';

function aplanar(rutas: Route[], prefijo = ''): Route[] {
  return rutas.flatMap((r) => {
    const ruta = [prefijo, r.path].filter(Boolean).join('/');
    return [{ ...r, path: ruta }, ...aplanar(r.children ?? [], ruta)];
  });
}

describe('Rutas del tutor académico', () => {
  const hojas = aplanar(RUTAS_TUTOR_ACADEMICO).filter((r) => r.component);

  it('cumple el contrato de rutas', () => {
    expect(hojas.map((r) => r.path)).toEqual(['', 'pendientes', 'revisar/reporte', 'revisar/plan', 'revisar/informe', 'tutorados', 'practica', 'evaluacion']);
  });

  it('cada pantalla fija su título y sus migas', () => {
    for (const ruta of hojas) {
      expect(ruta.data?.['titulo'], ruta.path).toBeTruthy();
      expect(ruta.data?.['migas'], ruta.path).toBeInstanceOf(Array);
      expect(ruta.title, ruta.path).toBeTruthy();
    }
    expect(hojas.find((r) => r.path === '')?.data?.['foto']).toBe(true);
  });

  it('las migas llevan texto y, si enlazan, enlace dentro del rol', () => {
    for (const ruta of hojas) {
      for (const miga of ruta.data!['migas'] as Array<{ texto: string; enlace?: string }>) {
        expect(miga.texto).toBeTruthy();
        if (miga.enlace) expect(miga.enlace.startsWith('/tutor-academico')).toBe(true);
      }
    }
  });

  it('registra TutorAcademicoApi → TutorAcademicoMock en los providers del padre', () => {
    expect(RUTAS_TUTOR_ACADEMICO[0].providers).toEqual([{ provide: TutorAcademicoApi, useClass: TutorAcademicoMock }]);
  });
});

describe('Rutas del tutor académico en modo real', () => {
  const real = rutasTutorAcademico(false);
  const demo = rutasTutorAcademico(true);
  const hojasReal = aplanar(real).filter((r) => r.component);
  const hojasDemo = aplanar(demo).filter((r) => r.component);

  it('conserva paths, títulos y data base de las rutas demo, ajustando las migas reales de evaluación', () => {
    const sinMigasEval = (lista: Route[]) =>
      lista.map((r) => [r.path, r.title, r.path === 'evaluacion' ? { ...r.data, migas: undefined } : r.data]);
    expect(sinMigasEval(hojasReal)).toEqual(sinMigasEval(hojasDemo));

    const migasEvalReal = hojasReal.find((r) => r.path === 'evaluacion')?.data?.['migas'] as Array<{
      texto: string;
      enlace?: string;
    }>;
    expect(migasEvalReal).toEqual([
      { texto: 'Pendientes de revisión', enlace: '/tutor-academico/pendientes' },
      { texto: 'Evaluación final' },
    ]);
  });

  it('el modo demo sigue proveyendo el mock', () => {
    expect(demo[0].providers).toEqual([{ provide: TutorAcademicoApi, useClass: TutorAcademicoMock }]);
  });

  it('el modo real provee solo el adaptador HTTP y no hay TutorAcademicoMock en ningún provider', () => {
    expect(real[0].providers).toEqual([TutorAcademicoHttp]);
    const recorrer = (rutas: Route[]): Route[] => rutas.flatMap((r) => [r, ...recorrer(r.children ?? [])]);
    for (const r of recorrer(real)) {
      expect(JSON.stringify(r.providers ?? [], (_k, v) => (typeof v === 'function' ? v.name : v))).not.toContain('TutorAcademicoMock');
      expect(r.providers ?? []).not.toContainEqual(expect.objectContaining({ useClass: TutorAcademicoMock }));
    }
  });

  it('usa las pantallas reales y NoDisponible donde no hay API', () => {
    const por = (path: string) => hojasReal.find((r) => r.path === path)?.component;
    expect(por('pendientes')).toBe(PendientesReal);
    expect(por('revisar/reporte')).toBe(RevisarReporteReal);
    expect(por('revisar/informe')).toBe(RevisarInformeReal);
    expect(por('evaluacion')).toBe(EvaluacionFinalReal);
    for (const p of ['', 'tutorados', 'practica', 'revisar/plan']) expect(por(p), p).toBe(NoDisponible);
    expect(hojasReal.find((r) => r.path === '')?.data?.['foto']).toBe(true);
  });
});
