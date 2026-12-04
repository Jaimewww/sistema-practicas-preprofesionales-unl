import type { Provider, Type } from '@angular/core';
import { Routes } from '@angular/router';
import { environment } from '../../../environments/environment';
import { NuevoReporte } from '../reportes/nuevo-reporte';
import { EstudianteApi } from './estudiante.api';
import { EstudianteMock } from './estudiante.mock';
import { InformeFinal } from './informe-final';
import { InformeFinalReal } from './informe-final-real';
import { MisPracticas } from './mis-practicas';
import { MisPracticasReal } from './mis-practicas-real';
import { NoDisponibleEstudiante } from './no-disponible';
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
import { PracticaResumen } from './practica-resumen';
import { PracticaResumenReal } from './practica-resumen-real';
import { ReporteSemana } from './reporte-semanal';
import { ReporteSemanalReal } from './reporte-semanal-real';
import { ReportesEstudianteHttp } from './reportes-estudiante.http';
import { TableroEstudiante } from './tablero-estudiante';

const INICIO = { texto: 'Inicio', enlace: '/estudiante' };
const PRACTICAS = { texto: 'Mis prácticas', enlace: '/estudiante/mis-practicas' };
const MI_PRACTICA = { texto: 'Mi práctica', enlace: '/estudiante/practica' };

/** `npm start` (demo) conserva la pantalla del prototipo; `start:real` usa la que habla con el API. */
const pantalla = (useMock: boolean, demo: Type<unknown>, real: Type<unknown>): Type<unknown> =>
  useMock ? demo : real;

/**
 * Rutas de «Estudiante» (prefijo `/estudiante`). Las pantallas del rol van en `children` con su
 * `data: { titulo, migas }`; en modo simulado `EstudianteApi` → `EstudianteMock` va en `providers`
 * del padre porque las pantallas del prototipo lo inyectan. En modo real no se provee: cada pantalla
 * usa su adaptador HTTP o `NoDisponibleEstudiante` (el tablero depende de la semana actual, que el
 * API no ofrece).
 *
 * Plan de actividades, pestaña Plan e informe final ya tienen variante real (C-09 y C-10): cada
 * entrada conserva su `path`, título y migas y elige el componente con `environment.useMock`.
 * En modo real la entrada provee `PlanInformeHttp`, el adaptador que habla con el API; en modo
 * simulado no se provee nada y la pantalla es la de siempre. Los reportes semanales (C-03) siguen
 * el mismo patrón con `ReportesEstudianteHttp` (también el resumen); Mis prácticas usa `PracticasApi`
 * y el marco de la práctica, `PracticaEstudianteHttp` con la ficha de `?vista=estudiante`.
 */
export function rutasEstudiante(useMock: boolean): Routes {
  const planInforme: Provider[] = useMock ? [] : [PlanInformeHttp];
  const reportes: Provider[] = useMock ? [] : [ReportesEstudianteHttp];
  const practica: Provider[] = useMock ? [] : [PracticaEstudianteHttp];
  // Real: ninguna pantalla inyecta `EstudianteApi`, así que `EstudianteMock` no se provee: el modo real nunca cae en datos simulados.
  const prototipo: Provider[] = useMock ? [{ provide: EstudianteApi, useClass: EstudianteMock }] : [];
  return [
    {
      path: '',
      providers: prototipo,
      children: [
        {
          path: '',
          component: pantalla(useMock, TableroEstudiante, NoDisponibleEstudiante),
          title: 'Tablero · Prácticas UNL',
          data: { titulo: 'Tablero', migas: [{ texto: 'Inicio' }], foto: true },
        },
        {
          path: 'mis-practicas',
          component: pantalla(useMock, MisPracticas, MisPracticasReal),
          title: 'Mis prácticas · Prácticas UNL',
          data: {
            titulo: 'Mis prácticas',
            migas: [INICIO, { texto: 'Prácticas' }, { texto: 'Mis prácticas' }],
          },
        },
        // Datos de la práctica y pestañas compartidos por resumen, plan y reportes.
        {
          path: 'practica',
          component: pantalla(useMock, PracticaLayout, PracticaLayoutReal),
          providers: practica,
          children: [
            {
              path: '',
              component: pantalla(useMock, PracticaResumen, PracticaResumenReal),
              providers: reportes,
              title: 'Mi práctica · Prácticas UNL',
              data: { titulo: 'Mi práctica', migas: [INICIO, PRACTICAS, { texto: 'Mi práctica' }] },
            },
            {
              path: 'plan',
              component: pantalla(useMock, PracticaPlan, PracticaPlanReal),
              providers: planInforme,
              title: 'Plan de la práctica · Prácticas UNL',
              data: {
                titulo: 'Plan de actividades',
                migas: [INICIO, PRACTICAS, MI_PRACTICA, { texto: 'Plan' }],
              },
            },
            {
              path: 'reportes',
              component: pantalla(useMock, PracticaReportes, PracticaReportesReal),
              providers: reportes,
              title: 'Reportes semanales · Prácticas UNL',
              data: {
                titulo: 'Reportes semanales',
                migas: [INICIO, PRACTICAS, MI_PRACTICA, { texto: 'Reportes semanales' }],
              },
            },
          ],
        },
        {
          path: 'plan',
          component: pantalla(useMock, PlanActividades, PlanActividadesReal),
          providers: planInforme,
          title: 'Plan de actividades · Prácticas UNL',
          data: {
            titulo: 'Plan de actividades',
            migas: [INICIO, PRACTICAS, MI_PRACTICA, { texto: 'Plan de actividades' }],
          },
        },
        // E4: en demo reutiliza el componente existente (también sigue en /reportes/nuevo).
        {
          path: 'reportes/nuevo',
          component: pantalla(useMock, NuevoReporte, NuevoReporteReal),
          providers: reportes,
          title: 'Registrar horas · Prácticas UNL',
          data: {
            titulo: 'Registrar horas',
            migas: [
              { texto: 'Inicio', enlace: '/estudiante' },
              { texto: 'Prácticas' },
              { texto: 'Registrar horas' },
            ],
          },
        },
        {
          path: 'reporte',
          component: pantalla(useMock, ReporteSemana, ReporteSemanalReal),
          providers: reportes,
          title: 'Reporte semanal · Prácticas UNL',
          data: {
            titulo: 'Reporte semanal',
            migas: [INICIO, PRACTICAS, MI_PRACTICA, { texto: 'Reporte semanal' }],
          },
        },
        {
          path: 'informe-final',
          component: pantalla(useMock, InformeFinal, InformeFinalReal),
          providers: planInforme,
          title: 'Informe final · Prácticas UNL',
          data: {
            titulo: 'Informe final',
            migas: [INICIO, PRACTICAS, MI_PRACTICA, { texto: 'Informe final' }],
          },
        },
      ],
    },
  ];
}

/** Configuración activa: la que consume `app.routes.ts` con el lazy loading de `/estudiante`. */
export const RUTAS_ESTUDIANTE: Routes = rutasEstudiante(environment.useMock);
