import { Provider, Type } from '@angular/core';
import { Routes } from '@angular/router';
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
const pantalla = (useMock: boolean, demo: Type<unknown>, real: Type<unknown>): Type<unknown> =>
  useMock ? demo : real;

/**
 * Rutas de Dirección. El demo conserva todos sus componentes; solo el historial
 * tiene variante real y recibe `DirectorHistorialHttp` cuando `useMock=false`.
 */
export function rutasDirector(useMock: boolean): Routes {
  const historialReal: Provider[] = useMock ? [] : [DirectorHistorialHttp];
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
          component: pantalla(useMock, CierreLayout, CierreLayoutReal),
          children: [
            {
              path: '',
              component: CierreResumen,
              title: 'Detalle del cierre · Prácticas UNL',
              data: { titulo: 'Detalle del cierre', migas: [INICIO, CIERRES, { texto: 'Detalle del cierre' }] },
            },
            {
              path: 'historial',
              component: pantalla(useMock, CierreHistorial, CierreHistorialReal),
              providers: historialReal,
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
