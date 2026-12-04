import type { Route, Routes } from '@angular/router';
import { environment } from '../../../environments/environment';
import { CierreHistorial } from './cierre-historial';
import { CierreHistorialReal } from './cierre-historial-real';
import { CierreLayout } from './cierre-layout';
import { CierreLayoutReal } from './cierre-layout-real';
import { CierreResumen } from './cierre-resumen';
import { Cierres } from './cierres';
import { DirectorHistorialHttp } from './director-historial.http';
import { DirectorApi } from './director.api';
import { DirectorMock } from './director.mock';
import { TableroDirector } from './tablero-director';

const INICIO = { texto: 'Inicio', enlace: '/director' };
const CIERRES = { texto: 'Cierres de mi carrera', enlace: '/director/cierres' };
function historialReal(path: string): Route {
  return {
    path,
    pathMatch: 'full',
    component: CierreHistorialReal,
    providers: [DirectorHistorialHttp],
    title: 'Historial de prácticas · Prácticas UNL',
    data: { titulo: 'Historial de prácticas', migas: [INICIO, { texto: 'Historial' }] },
  };
}

/** Dirección real consulta el historial; el tablero y el resumen del demo no son fuentes reales. */
export function rutasDirector(useMock: boolean): Routes {
  if (!useMock) {
    return [
      {
        path: '',
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'cierres' },
          { path: 'cierres', component: CierreLayoutReal, children: [historialReal('')] },
          {
            path: 'cierre',
            component: CierreLayoutReal,
            children: [historialReal(''), historialReal('historial')],
          },
        ],
      },
    ];
  }
  return [
    {
      path: '',
      providers: [{ provide: DirectorApi, useClass: DirectorMock }],
      children: [
        {
          path: '',
          component: TableroDirector,
          title: 'Tablero · Prácticas UNL',
          data: { titulo: 'Tablero', migas: [{ texto: 'Inicio' }], foto: true },
        },
        {
          path: 'cierres',
          component: Cierres,
          title: 'Cierres de mi carrera · Prácticas UNL',
          data: { titulo: 'Cierres de mi carrera', migas: [INICIO, { texto: 'Cierres de mi carrera' }] },
        },
        {
          path: 'cierre',
          component: CierreLayout,
          children: [
            {
              path: '',
              component: CierreResumen,
              title: 'Detalle del cierre · Prácticas UNL',
              data: { titulo: 'Detalle del cierre', migas: [INICIO, CIERRES, { texto: 'Detalle del cierre' }] },
            },
            {
              path: 'historial',
              component: CierreHistorial,
              title: 'Historial del cierre · Prácticas UNL',
              data: { titulo: 'Historial del cierre', migas: [INICIO, CIERRES, { texto: 'Historial' }] },
            },
          ],
        },
      ],
    },
  ];
}

/** Configuración activa consumida por el lazy loading de `/director`. */
export const RUTAS_DIRECTOR: Routes = rutasDirector(environment.useMock);
