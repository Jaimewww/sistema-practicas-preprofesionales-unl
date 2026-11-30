import { firstValueFrom } from 'rxjs';
import { AnalistaMock } from './analista.mock';

describe('AnalistaMock', () => {
  it('reúne 20 componentes cerrados de 3 carreras, 10 aprobados y 10 no aprobados', async () => {
    const m = new AnalistaMock();
    m.demoraMs = 0;
    const filas = await firstValueFrom(m.consolidado());
    expect(filas).toHaveLength(20);
    expect(new Set(filas.map((f) => f.carrera))).toEqual(new Set(['Computación', 'Electrónica', 'Agroforestal']));
    expect(filas.filter((f) => f.resultado === 'aprobada')).toHaveLength(10);
    expect(filas.filter((f) => f.resultado === 'no_aprobada')).toHaveLength(10);
  });
});
