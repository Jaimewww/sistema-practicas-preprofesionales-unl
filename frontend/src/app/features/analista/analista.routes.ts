import { Routes } from '@angular/router';
import { AnalistaApi } from './analista.api';
import { AnalistaMock } from './analista.mock';
import { Consolidado } from './consolidado';
import { Exportacion } from './exportacion';
import { TableroAnalista } from './tablero-analista';

const INICIO = { texto: 'Inicio', enlace: '/analista' };
const CONSOLIDADO = { texto: 'Consolidado general', enlace: '/analista/consolidado' };

/**
 * Rutas de «Analista de prácticas (DVS)» (prefijo `/analista`). Las pantallas del rol van en `children` con su
 * `data: { titulo, migas }`; `AnalistaApi` → `AnalistaMock` va en `providers` del padre.
 */
export const RUTAS_ANALISTA: Routes = [
  {
    path: '',
    providers: [{ provide: AnalistaApi, useClass: AnalistaMock }],
    children: [
      {
        path: '',
        component: TableroAnalista,
        title: 'Tablero · Prácticas UNL',
        data: { titulo: 'Tablero', migas: [{ texto: 'Inicio' }], foto: true },
      },
      {
        path: 'consolidado',
        component: Consolidado,
        title: 'Consolidado general · Prácticas UNL',
        data: { titulo: 'Consolidado general', migas: [INICIO, { texto: 'Prácticas' }, { texto: 'Consolidado general' }] },
      },
      {
        path: 'exportacion',
        component: Exportacion,
        title: 'Exportación · Prácticas UNL',
        data: { titulo: 'Exportación del consolidado', migas: [INICIO, { texto: 'Prácticas' }, CONSOLIDADO, { texto: 'Exportación' }] },
      },
    ],
  },
];
