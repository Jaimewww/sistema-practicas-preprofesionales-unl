import { abrir, textoDe } from './pruebas';

describe('Tablero de la entidad receptora (N0)', () => {
  it('muestra los KPIs del catálogo y las entidades para revisar', async () => {
    const { vista } = await abrir('/entidad-receptora');
    const texto = textoDe(vista);
    expect(texto).toContain('Entidades 6 En el catálogo');
    expect(texto).toContain('Instrumento vigente 5 Convenio o carta de compromiso');
    expect(texto).toContain('Instrumento vencido 1 Con prácticas aún en curso');
    expect(texto).toContain('Prácticas vigentes');
    expect(texto).toContain('Para revisar');
    expect([...vista.querySelectorAll('.lista-lineas li strong')].map((s) => s.textContent?.trim())).toEqual([
      'Agroindustrias del Norte Cía. Ltda.',
      'GAD Parroquial de Vilcabamba',
      'GAD Municipal de Catamayo',
    ]);
    expect(texto).toContain('Convenio CONV-2025-031 · hasta 31/03/2026 Vencido');
    expect(texto).toContain('La gestión de convenios y cartas de compromiso corresponde al proyecto R');
  });

  it('enlaza al catálogo y a los convenios y no ofrece botones que modifiquen datos', async () => {
    const { vista } = await abrir('/entidad-receptora');
    expect(vista.querySelector('a[href="/entidad-receptora/catalogo"]')?.textContent).toContain('Ver el catálogo');
    expect(vista.querySelector('a[href="/entidad-receptora/convenios"]')?.textContent).toContain('Convenios y cartas');
    expect(vista.querySelectorAll('button')).toHaveLength(0);
  });
});
