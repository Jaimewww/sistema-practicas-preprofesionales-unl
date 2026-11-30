/// <reference types="vitest/globals" />
import { Route } from '@angular/router';
import { AnalistaApi } from './analista.api';
import { AnalistaMock } from './analista.mock';
import { RUTAS_ANALISTA } from './analista.routes';

function aplanar(rutas: Route[], prefijo = ''): Route[] {
  return rutas.flatMap((r) => {
    const ruta = [prefijo, r.path].filter(Boolean).join('/');
    return [{ ...r, path: ruta }, ...aplanar(r.children ?? [], ruta)];
  });
}

describe('Rutas del analista', () => {
  const hojas = aplanar(RUTAS_ANALISTA).filter((r) => r.component && r.data);

  it('cumple el contrato de rutas', () => {
    expect(hojas.map((r) => r.path)).toEqual(['', 'consolidado', 'exportacion']);
  });

  it('cada pantalla fija su título y sus migas', () => {
    for (const ruta of hojas) {
      expect(ruta.data?.['titulo'], ruta.path).toBeTruthy();
      expect(ruta.data?.['migas'], ruta.path).toBeInstanceOf(Array);
      expect(ruta.title, ruta.path).toBeTruthy();
    }
    expect(hojas.find((r) => r.path === '')?.data?.['foto']).toBe(true);
  });

  it('registra AnalistaApi → AnalistaMock en los providers del padre', () => {
    expect(RUTAS_ANALISTA[0].providers).toEqual([{ provide: AnalistaApi, useClass: AnalistaMock }]);
  });
});
