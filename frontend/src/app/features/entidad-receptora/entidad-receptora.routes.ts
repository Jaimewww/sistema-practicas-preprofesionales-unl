import { Routes } from '@angular/router';
import { Catalogo } from './catalogo';
import { Convenios } from './convenios';
import { DetalleEntidadPantalla } from './detalle-entidad';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import { EntidadReceptoraMock } from './entidad-receptora.mock';
import { TableroEntidadReceptora } from './tablero-entidad-receptora';

const INICIO = { texto: 'Inicio', enlace: '/entidad-receptora' };
const CATALOGO = { texto: 'Catálogo de entidades', enlace: '/entidad-receptora/catalogo' };

/**
 * Rutas de «Entidad receptora» (prefijo `/entidad-receptora`). Las pantallas del rol van en `children` con su
 * `data: { titulo, migas }`; `EntidadReceptoraApi` → `EntidadReceptoraMock` va en `providers` del padre.
 */
export const RUTAS_ENTIDAD_RECEPTORA: Routes = [
  {
    path: '',
    providers: [{ provide: EntidadReceptoraApi, useClass: EntidadReceptoraMock }],
    children: [
      {
        path: '',
        component: TableroEntidadReceptora,
        title: 'Tablero · Prácticas UNL',
        data: { titulo: 'Tablero', migas: [{ texto: 'Inicio' }], foto: true },
      },
      {
        path: 'catalogo',
        component: Catalogo,
        title: 'Catálogo de entidades · Prácticas UNL',
        data: { titulo: 'Catálogo de entidades', migas: [INICIO, { texto: 'Catálogo de entidades' }] },
      },
      // `?e=` elige la entidad.
      {
        path: 'entidad',
        component: DetalleEntidadPantalla,
        title: 'Detalle de la entidad · Prácticas UNL',
        data: { titulo: 'Detalle de la entidad', migas: [INICIO, CATALOGO, { texto: 'Detalle de la entidad' }] },
      },
      {
        path: 'convenios',
        component: Convenios,
        title: 'Convenios y cartas de compromiso · Prácticas UNL',
        data: { titulo: 'Convenios y cartas de compromiso', migas: [INICIO, { texto: 'Convenios y cartas de compromiso' }] },
      },
    ],
  },
];
