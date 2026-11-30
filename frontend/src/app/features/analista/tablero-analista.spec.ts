import { abrir, textoDe } from './pruebas';

describe('Tablero del analista (A0)', () => {
  it('muestra los KPIs entre carreras y los accesos', async () => {
    const { vista } = await abrir('/analista');
    const texto = textoDe(vista);
    expect(texto).toContain('Componentes cerrados 20 Computación, Electrónica y Agroforestal');
    expect(texto).toContain('Aprobados 10');
    expect(texto).toContain('No aprobados 10');
    expect(texto).toContain('Carreras 3');
    expect(texto).toContain('Solo consulta: no se edita ninguna práctica desde esta vista.');
    expect(vista.querySelector('a[href="/analista/consolidado"]')?.textContent).toContain('Abrir el consolidado');
    expect(vista.querySelector('a[href="/analista/exportacion"]')?.textContent).toContain('Exportar CSV');
  });

  it('no ofrece botones que modifiquen datos', async () => {
    const { vista } = await abrir('/analista');
    expect(vista.querySelectorAll('button')).toHaveLength(0);
  });
});
