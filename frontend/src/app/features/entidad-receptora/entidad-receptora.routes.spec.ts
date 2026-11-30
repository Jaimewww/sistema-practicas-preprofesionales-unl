/// <reference types="vitest/globals" />
import { Route } from '@angular/router';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import { EntidadReceptoraMock } from './entidad-receptora.mock';
import { RUTAS_ENTIDAD_RECEPTORA } from './entidad-receptora.routes';

function aplanar(rutas: Route[], prefijo = ''): Route[] {
  return rutas.flatMap((r) => {
    const ruta = [prefijo, r.path].filter(Boolean).join('/');
    return [{ ...r, path: ruta }, ...aplanar(r.children ?? [], ruta)];
  });
}

describe('Rutas de la entidad receptora', () => {
  const hojas = aplanar(RUTAS_ENTIDAD_RECEPTORA).filter((r) => r.component && r.data);

  it('cumple el contrato de rutas', () => {
    expect(hojas.map((r) => r.path)).toEqual(['', 'catalogo', 'entidad', 'convenios']);
  });

  it('cada pantalla fija su título y sus migas', () => {
    for (const ruta of hojas) {
      expect(ruta.data?.['titulo'], ruta.path).toBeTruthy();
      expect(ruta.data?.['migas'], ruta.path).toBeInstanceOf(Array);
      expect(ruta.title, ruta.path).toBeTruthy();
    }
    expect(hojas.find((r) => r.path === '')?.data?.['foto']).toBe(true);
  });

  it('registra EntidadReceptoraApi → EntidadReceptoraMock en los providers del padre', () => {
    expect(RUTAS_ENTIDAD_RECEPTORA[0].providers).toEqual([{ provide: EntidadReceptoraApi, useClass: EntidadReceptoraMock }]);
  });
});
