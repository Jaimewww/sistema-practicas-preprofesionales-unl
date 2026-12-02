import type { Provider, Type } from '@angular/core';
import { Routes } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ConfirmarReporte } from './confirmar-reporte';
import { InformeExterno } from './informe-externo';
import { MisPracticantes } from './mis-practicantes';
import { ConfirmarReporteReal } from './confirmar-reporte-real';
import { NoDisponible } from './no-disponible';
import { PracticantesReal } from './practicantes-real';
import { ReportesPorConfirmarReal } from './reportes-por-confirmar-real';
import { ReportarIncumplimiento } from './reportar-incumplimiento';
import { ReportesPorConfirmar } from './reportes-por-confirmar';
import { TableroTutorEntidad } from './tablero-tutor-entidad';
import { TutorEntidadApi } from './tutor-entidad.api';
import { TutorEntidadHttp } from './tutor-entidad.http';
import { TutorEntidadMock } from './tutor-entidad.mock';

const INICIO = { texto: 'Inicio', enlace: '/tutor-entidad' };
const PRACTICAS = { texto: 'Prácticas' };
const PRACTICANTES = { texto: 'Mis practicantes', enlace: '/tutor-entidad/practicantes' };
const POR_CONFIRMAR = { texto: 'Reportes por confirmar', enlace: '/tutor-entidad/reportes-por-confirmar' };

/** `npm start` (demo) conserva las pantallas del prototipo; `start:real` usa las del API o `NoDisponible`. */
const pantalla = (useMock: boolean, demo: Type<unknown>, real: Type<unknown>): Type<unknown> => (useMock ? demo : real);

/**
 * Rutas de «Tutor de la entidad» (prefijo `/tutor-entidad`). Las pantallas del rol van en `children` con su
 * `data: { titulo, migas }`; `TutorEntidadApi` → `TutorEntidadMock` va en `providers` del padre (rol solo con datos simulados).
 */
export function rutasTutorEntidad(useMock: boolean): Routes {
  // Real: solo el adaptador HTTP; `TutorEntidadMock` no está en ningún provider.
  const providers: Provider[] = useMock ? [{ provide: TutorEntidadApi, useClass: TutorEntidadMock }] : [TutorEntidadHttp];
  return [
  {
    path: '',
    providers,
    children: [
      {
        path: '',
        component: pantalla(useMock, TableroTutorEntidad, NoDisponible),
        title: 'Tablero · Prácticas UNL',
        data: { titulo: 'Tablero', migas: [{ texto: 'Inicio' }], foto: true },
      },
      {
        path: 'practicantes',
        component: pantalla(useMock, MisPracticantes, PracticantesReal),
        title: 'Mis practicantes · Prácticas UNL',
        data: { titulo: 'Mis practicantes', migas: [INICIO, PRACTICAS, { texto: 'Mis practicantes' }] },
      },
      {
        path: 'reportes-por-confirmar',
        component: pantalla(useMock, ReportesPorConfirmar, ReportesPorConfirmarReal),
        title: 'Reportes por confirmar · Prácticas UNL',
        data: { titulo: 'Reportes por confirmar', migas: [INICIO, PRACTICAS, { texto: 'Reportes por confirmar' }] },
      },
      {
        path: 'confirmar-reporte',
        component: pantalla(useMock, ConfirmarReporte, ConfirmarReporteReal),
        title: 'Confirmar reporte · Prácticas UNL',
        data: { titulo: 'Confirmar reporte', migas: [INICIO, PRACTICAS, POR_CONFIRMAR, { texto: 'Confirmar reporte' }] },
      },
      {
        path: 'informe-externo',
        component: pantalla(useMock, InformeExterno, NoDisponible),
        title: 'Informe externo · Prácticas UNL',
        data: { titulo: 'Informe externo', migas: [INICIO, PRACTICAS, PRACTICANTES, { texto: 'Informe externo' }] },
      },
      {
        path: 'incumplimiento',
        component: pantalla(useMock, ReportarIncumplimiento, NoDisponible),
        title: 'Reportar incumplimiento · Prácticas UNL',
        data: { titulo: 'Reportar incumplimiento', migas: [INICIO, PRACTICAS, PRACTICANTES, { texto: 'Reportar incumplimiento' }] },
      },
    ],
  },
  ];
}

/** Configuración activa: la que consume `app.routes.ts` con el lazy loading de `/tutor-entidad`. */
export const RUTAS_TUTOR_ENTIDAD: Routes = rutasTutorEntidad(environment.useMock);
