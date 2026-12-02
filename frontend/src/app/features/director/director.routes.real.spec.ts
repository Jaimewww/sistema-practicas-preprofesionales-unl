import type { Route } from '@angular/router';
import { CierreHistorial } from './cierre-historial';
import { CierreHistorialReal } from './cierre-historial-real';
import { DirectorHistorialHttp } from './director-historial.http';
import { rutasDirector } from './director.routes';

function rutaHistorial(rutas: Route[]): Route {
  const cierre = rutas[0].children?.find((ruta) => ruta.path === 'cierre');
  const historial = cierre?.children?.find((ruta) => ruta.path === 'historial');
  if (!historial) throw new Error('Falta la ruta de historial');
  return historial;
}

describe('Rutas de Dirección según environment.useMock', () => {
  it('conserva el componente demo cuando useMock es true', () => {
    expect(rutaHistorial(rutasDirector(true)).component).toBe(CierreHistorial);
  });

  it('usa la variante y el servicio reales cuando useMock es false', () => {
    const ruta = rutaHistorial(rutasDirector(false));

    expect(ruta.component).toBe(CierreHistorialReal);
    expect(ruta.providers).toContain(DirectorHistorialHttp);
  });
});
