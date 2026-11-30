import { abrir, textoDe } from './pruebas';

describe('Consolidado general (A1)', () => {
  it('lista los componentes cerrados de las tres carreras con su conteo', async () => {
    const { vista } = await abrir('/analista/consolidado');
    expect(vista.querySelectorAll('tbody tr')).toHaveLength(20);
    const texto = textoDe(vista);
    expect(texto).toContain('20 componentes cerrados · solo consulta');
    for (const c of ['Computación', 'Electrónica', 'Agroforestal']) expect(texto).toContain(c);
    expect([...vista.querySelectorAll('th')].map((t) => t.textContent)).toEqual([
      'Estudiante', 'Carrera', 'Período', 'Componente', 'Horas validadas', 'Requeridas', 'Resultado', 'Fecha de cierre',
    ]);
    expect(texto).toContain('04/06/2026');
  });

  it('el filtro de período filtra las filas', async () => {
    const { vista, esperar } = await abrir('/analista/consolidado');
    const s = vista.querySelector<HTMLSelectElement>('#f-periodo')!;
    s.value = 'SEP.25-ENE.26 GRADO';
    s.dispatchEvent(new Event('change'));
    await esperar();
    const filas = vista.querySelectorAll('tbody tr');
    expect(filas).toHaveLength(2);
    for (const c of vista.querySelectorAll('tbody tr td:nth-child(3)')) expect(c.textContent).toBe('SEP.25-ENE.26 GRADO');
    expect(textoDe(vista)).toContain('2 componentes cerrados');
  });

  it('el filtro de componente filtra las filas', async () => {
    const { vista, esperar } = await abrir('/analista/consolidado');
    const s = vista.querySelector<HTMLSelectElement>('#f-comp')!;
    s.value = 'laboral';
    s.dispatchEvent(new Event('change'));
    await esperar();
    const filas = vista.querySelectorAll('tbody tr');
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.length).toBeLessThan(20);
    for (const c of vista.querySelectorAll('tbody tr td:nth-child(4)')) expect(c.textContent).toBe('Laboral');
  });

  it('las horas mínimas (Contador) filtran y el + suma de a 8', async () => {
    const { vista, esperar } = await abrir('/analista/consolidado');
    const entrada = vista.querySelector<HTMLInputElement>('#f-horas')!;
    entrada.value = '100';
    entrada.dispatchEvent(new Event('input'));
    entrada.dispatchEvent(new Event('change'));
    await esperar();
    const filas = [...vista.querySelectorAll('tbody tr td:nth-child(5)')];
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.length).toBeLessThan(20);
    for (const c of filas) expect(parseInt(c.textContent ?? '0', 10)).toBeGreaterThanOrEqual(100);
    vista.querySelector<HTMLButtonElement>('button[aria-label="Aumentar Horas validadas mínimas"]')!.click();
    await esperar();
    expect(vista.querySelector<HTMLInputElement>('#f-horas')!.value).toBe('108');
  });

  it('sin coincidencias muestra el estado vacío y «Limpiar» restablece', async () => {
    const { vista, esperar } = await abrir('/analista/consolidado');
    const entrada = vista.querySelector<HTMLInputElement>('#f-horas')!;
    entrada.value = '200';
    entrada.dispatchEvent(new Event('input'));
    entrada.dispatchEvent(new Event('change'));
    const s = vista.querySelector<HTMLSelectElement>('#f-comp')!;
    s.value = 'comunitaria';
    s.dispatchEvent(new Event('change'));
    await esperar();
    expect(vista.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(textoDe(vista)).toContain('Sin prácticas cerradas para los filtros seleccionados');
    expect(textoDe(vista)).toContain('0 componentes cerrados');
    vista.querySelector<HTMLButtonElement>('#limpiar')!.click();
    await esperar();
    expect(vista.querySelectorAll('tbody tr')).toHaveLength(20);
  });

  it('es solo lectura: los únicos botones son Limpiar y los del contador', async () => {
    const { vista } = await abrir('/analista/consolidado');
    const textos = [...vista.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim());
    expect(textos).toEqual(['Disminuir Horas validadas mínimas', 'Aumentar Horas validadas mínimas', 'Limpiar']);
  });
});
