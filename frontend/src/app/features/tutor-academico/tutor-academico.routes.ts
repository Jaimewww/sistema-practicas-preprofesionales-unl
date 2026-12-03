import type { Provider, Type } from '@angular/core';
import { Routes } from '@angular/router';
import { environment } from '../../../environments/environment';
import { EvaluacionFinal } from './evaluacion-final';
import { EvaluacionFinalReal } from './evaluacion-final-real';
import { NoDisponible } from './no-disponible';
import { Pendientes } from './pendientes';
import { PendientesReal } from './pendientes-real';
import { PracticaTutorado } from './practica';
import { RevisarInforme } from './revisar-informe';
import { RevisarInformeReal } from './revisar-informe-real';
import { RevisarPlan } from './revisar-plan';
import { RevisarReporte } from './revisar-reporte';
import { RevisarReporteReal } from './revisar-reporte-real';
import { TableroTutorAcademico } from './tablero-tutor-academico';
import { TutorAcademicoApi } from './tutor-academico.api';
import { TutorAcademicoHttp } from './tutor-academico.http';
import { TutorAcademicoMock } from './tutor-academico.mock';
import { Tutorados } from './tutorados';

const INICIO = { texto: 'Inicio', enlace: '/tutor-academico' };
const PENDIENTES = { texto: 'Pendientes de revisión', enlace: '/tutor-academico/pendientes' };
const TUTORADOS = { texto: 'Mis tutorados', enlace: '/tutor-academico/tutorados' };
const PRACTICA = { texto: 'Práctica del tutorado', enlace: '/tutor-academico/practica' };

/** `npm start` (demo) conserva las pantallas del prototipo; `start:real` usa las del API o `NoDisponible`. */
const pantalla = (useMock: boolean, demo: Type<unknown>, real: Type<unknown>): Type<unknown> =>
  useMock ? demo : real;

/**
 * Rutas de «Tutor académico» (prefijo `/tutor-academico`). Las pantallas del rol van en `children` con su
 * `data: { titulo, migas }`; `TutorAcademicoApi` → `TutorAcademicoMock` va en `providers` del padre.
 * Los parámetros de consulta eligen la variante: `r` (revisión) y `p` (práctica, evaluación).
 */
export function rutasTutorAcademico(useMock: boolean): Routes {
  // Real: solo el adaptador HTTP; `TutorAcademicoMock` no está en ningún provider (L3: sin API, `NoDisponible`).
  const providers: Provider[] = useMock
    ? [{ provide: TutorAcademicoApi, useClass: TutorAcademicoMock }]
    : [TutorAcademicoHttp];
  return [
    {
      path: '',
      providers,
      children: [
        {
          path: '',
          component: pantalla(useMock, TableroTutorAcademico, NoDisponible),
          title: 'Tablero · Prácticas UNL',
          data: { titulo: 'Tablero', migas: [{ texto: 'Inicio' }], foto: true },
        },
        {
          path: 'pendientes',
          component: pantalla(useMock, Pendientes, PendientesReal),
          title: 'Pendientes de revisión · Prácticas UNL',
          data: {
            titulo: 'Pendientes de revisión',
            migas: [INICIO, { texto: 'Prácticas' }, { texto: 'Pendientes de revisión' }],
          },
        },
        {
          path: 'revisar/reporte',
          component: pantalla(useMock, RevisarReporte, RevisarReporteReal),
          title: 'Revisar reporte semanal · Prácticas UNL',
          data: {
            titulo: 'Revisar reporte semanal',
            migas: [INICIO, PENDIENTES, { texto: 'Reporte semanal' }],
          },
        },
        {
          path: 'revisar/plan',
          component: pantalla(useMock, RevisarPlan, NoDisponible),
          title: 'Revisar plan de actividades · Prácticas UNL',
          data: {
            titulo: 'Revisar plan de actividades',
            migas: [INICIO, PENDIENTES, { texto: 'Plan de actividades' }],
          },
        },
        {
          path: 'revisar/informe',
          component: pantalla(useMock, RevisarInforme, RevisarInformeReal),
          title: 'Revisar informe final · Prácticas UNL',
          data: {
            titulo: 'Revisar informe final',
            migas: [INICIO, PENDIENTES, { texto: 'Informe final' }],
          },
        },
        {
          path: 'tutorados',
          component: pantalla(useMock, Tutorados, NoDisponible),
          title: 'Mis tutorados · Prácticas UNL',
          data: {
            titulo: 'Mis tutorados',
            migas: [INICIO, { texto: 'Prácticas' }, { texto: 'Mis tutorados' }],
          },
        },
        {
          path: 'practica',
          component: pantalla(useMock, PracticaTutorado, NoDisponible),
          title: 'Práctica del tutorado · Prácticas UNL',
          data: {
            titulo: 'Práctica del tutorado',
            migas: [INICIO, TUTORADOS, { texto: 'Práctica del tutorado' }],
          },
        },
        {
          path: 'evaluacion',
          component: pantalla(useMock, EvaluacionFinal, EvaluacionFinalReal),
          title: 'Evaluación final · Prácticas UNL',
          data: {
            titulo: 'Evaluación final',
            migas: useMock
              ? [INICIO, TUTORADOS, PRACTICA, { texto: 'Evaluación final' }]
              : [PENDIENTES, { texto: 'Evaluación final' }],
          },
        },
      ],
    },
  ];
}

/** Configuración activa: la que consume `app.routes.ts` con el lazy loading de `/tutor-academico`. */
export const RUTAS_TUTOR_ACADEMICO: Routes = rutasTutorAcademico(environment.useMock);
