import { abrir, textoDe } from './pruebas';

const nombres = (vista: HTMLElement) => [...vista.querySelectorAll('tbody tr td:first-child strong')].map((s) => s.textContent?.trim());
const elegir = async (vista: HTMLElement, id: string, valor: string, esperar: () => Promise<void>) => {
  const sel = vista.querySelector<HTMLSelectElement>(id)!;
  sel.value = valor;
  sel.dispatchEvent(new Event('change'));
  await esperar();
};

describe('Catálogo de entidades (N1)', () => {
  it('muestra las 6 entidades con instrumento, vigencia y prácticas vigentes', async () => {
    const { vista } = await abrir('/entidad-receptora/catalogo');
    const texto = textoDe(vista);
    expect(nombres(vista)).toHaveLength(6);
    expect(texto).toContain('6 entidades · vigencia calculada al 05/06/2026 · solo consulta');
    expect(texto).toContain('Convenio CONV-2025-014 15/01/2025 hasta 31/12/2027 Vigente');
    expect(texto).toContain('Carta de compromiso CC-2026-003 12/01/2026 hasta 31/12/2026 Vigente');
    expect(texto).toContain('Convenio CONV-2025-031 01/04/2025 hasta 31/03/2026 Vencido');
    expect(texto).toContain('Soluciones Informáticas del Sur Cía. Ltda.');
    expect(vista.querySelectorAll('tbody a[href^="/entidad-receptora/entidad?e="]')).toHaveLength(6);
  });

  it('el filtro por instrumento filtra las filas y actualiza el contador', async () => {
    const { vista, esperar } = await abrir('/entidad-receptora/catalogo');
    await elegir(vista, '#f-ins', 'carta', esperar);
    expect(nombres(vista)).toEqual(['Junta Parroquial de San Lucas', 'GAD Parroquial de Vilcabamba']);
    expect(textoDe(vista)).toContain('2 entidades ·');
  });

  it('el filtro por vigencia deja solo las vencidas', async () => {
    const { vista, esperar } = await abrir('/entidad-receptora/catalogo');
    await elegir(vista, '#f-vig', 'vencido', esperar);
    expect(nombres(vista)).toEqual(['Agroindustrias del Norte Cía. Ltda.']);
    expect(textoDe(vista)).toContain('1 entidad ·');
  });

  it('el mínimo de prácticas vigentes (Contador) filtra las filas', async () => {
    const { vista, esperar } = await abrir('/entidad-receptora/catalogo');
    const entrada = vista.querySelector<HTMLInputElement>('#f-pv')!;
    entrada.value = '2';
    entrada.dispatchEvent(new Event('input'));
    await esperar();
    expect(nombres(vista).length).toBeLessThan(6);
    expect(nombres(vista)).not.toContain('GAD Municipal de Catamayo');
    (vista.querySelector('button[aria-label="Aumentar Prácticas vigentes mínimas"]') as HTMLButtonElement).click();
    await esperar();
    expect(nombres(vista)).not.toContain('Junta Parroquial de San Lucas');
  });

  it('sin coincidencias muestra el estado vacío y «Limpiar» devuelve todas las filas', async () => {
    const { vista, esperar } = await abrir('/entidad-receptora/catalogo');
    await elegir(vista, '#f-ins', 'carta', esperar);
    await elegir(vista, '#f-vig', 'vencido', esperar);
    expect(nombres(vista)).toHaveLength(0);
    expect(textoDe(vista)).toContain('Sin entidades para esos filtros Cambie el instrumento, la vigencia o el mínimo de prácticas.');
    expect(textoDe(vista)).toContain('0 entidades');
    (vista.querySelector('button.boton-secundario') as HTMLButtonElement).click();
    await esperar();
    expect(nombres(vista)).toHaveLength(6);
  });

  it('no ofrece crear, editar ni firmar', async () => {
    const { vista } = await abrir('/entidad-receptora/catalogo');
    const botones = [...vista.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(botones.join(' ')).not.toMatch(/crear|nuev|editar|firmar|registrar/i);
  });
});
