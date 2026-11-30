import { construirCsv } from './csv.util';
import type { FilaGeneral } from './analista.model';
import { abrir, textoDe } from './pruebas';

const FILAS: FilaGeneral[] = [
  { estudiante: 'CORDOVA, VAZQUEZ "JOSE" LUIS', carrera: 'Computación', periodo: 'MAR.26-AGO.26 GRADO', componente: 'laboral', horasValidadas: 160, horasRequeridas: 160, resultado: 'aprobada', cierre: '2026-06-04' },
];

describe('CSV del consolidado general', () => {
  it('lleva BOM, encabezado, fecha ISO y escapa comas y comillas', () => {
    const csv = construirCsv(FILAS);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lineas = csv.slice(1).split('\r\n');
    expect(lineas[0]).toBe('estudiante,carrera,periodo,componente,horas_validadas,horas_requeridas,resultado,fecha_cierre');
    expect(lineas[1]).toBe('"CORDOVA, VAZQUEZ ""JOSE"" LUIS",Computación,MAR.26-AGO.26 GRADO,Laboral,160,160,Aprobada,2026-06-04');
    expect(lineas).toHaveLength(3);
  });
});

describe('Exportación (A2)', () => {
  const capturar = () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = (b: Blob | MediaSource) => {
      blobs.push(b as Blob);
      return 'blob:prueba';
    };
    URL.revokeObjectURL = () => undefined;
    return blobs;
  };

  it('muestra los filtros aplicados, el conteo y la vista previa', async () => {
    const { vista } = await abrir('/analista/exportacion');
    const texto = textoDe(vista);
    expect(texto).toContain('Se exportarán 20 filas con los filtros elegidos.');
    expect(texto).toContain('Período: todos');
    expect(texto).toContain('Componente: todos');
    expect(texto).toContain('Horas validadas mínimas: 0 h');
    expect(texto).toContain('Formato: CSV en UTF-8 , fechas en ISO 8601 (AAAA-MM-DD) y los filtros aplicados (RNF-10).');
    const previa = vista.querySelector('#previa')!.textContent!.split('\r\n').filter(Boolean);
    expect(previa).toHaveLength(7);
    expect(previa[0]).toContain('estudiante,carrera,periodo');
  });

  it('descarga un Blob UTF-8 con BOM y solo las filas filtradas', async () => {
    const { vista, esperar } = await abrir('/analista/exportacion');
    const s = vista.querySelector<HTMLSelectElement>('#x-periodo')!;
    s.value = 'SEP.25-ENE.26 GRADO';
    s.dispatchEvent(new Event('change'));
    await esperar();
    expect(textoDe(vista)).toContain('Período: SEP.25-ENE.26 GRADO');
    expect(textoDe(vista)).toContain('Se exportarán 2 filas');
    const blobs = capturar();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vista.querySelector<HTMLButtonElement>('#descargar')!.click();
    await esperar();
    expect(clic).toHaveBeenCalledOnce();
    expect(blobs).toHaveLength(1);
    expect(blobs[0].type).toBe('text/csv;charset=utf-8');
    const bytes = new Uint8Array(await blobs[0].arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lineas = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes).slice(1).split('\r\n').filter(Boolean);
    expect(lineas).toHaveLength(3);
    expect(lineas[0]).toBe('estudiante,carrera,periodo,componente,horas_validadas,horas_requeridas,resultado,fecha_cierre');
    for (const l of lineas.slice(1)) {
      expect(l).toContain('SEP.25-ENE.26 GRADO');
      expect(l).toMatch(/,2026-06-04$/);
    }
    expect(textoDe(vista)).toContain('Archivo consolidado-general-2026-06-05.csv generado con 2 filas.');
    clic.mockRestore();
  });

  it('sin filas avisa y deshabilita la descarga', async () => {
    const { vista, esperar } = await abrir('/analista/exportacion');
    const entrada = vista.querySelector<HTMLInputElement>('#x-horas')!;
    entrada.value = '256';
    entrada.dispatchEvent(new Event('input'));
    entrada.dispatchEvent(new Event('change'));
    await esperar();
    expect(textoDe(vista)).toContain('Se exportarán 0 filas');
    expect(textoDe(vista)).toContain('No hay filas con esos filtros: no se genera ningún archivo.');
    const boton = vista.querySelector<HTMLButtonElement>('#descargar')!;
    expect(boton.disabled).toBe(true);
    const blobs = capturar();
    boton.click();
    expect(blobs).toHaveLength(0);
  });

  it('es solo lectura: no hay más botones que descargar y el contador', async () => {
    const { vista } = await abrir('/analista/exportacion');
    expect([...vista.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())).toEqual([
      'Disminuir Horas validadas mínimas', 'Aumentar Horas validadas mínimas', 'Descargar CSV',
    ]);
  });
});
