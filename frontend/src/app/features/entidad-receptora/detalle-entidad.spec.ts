import { abrir, textoDe } from './pruebas';

describe('Detalle de la entidad (N1)', () => {
  it('muestra los datos del instrumento y las prácticas vigentes de la entidad', async () => {
    const { vista } = await abrir('/entidad-receptora/entidad?e=1');
    const texto = textoDe(vista);
    expect(texto).toContain('Universidad Nacional de Loja - Carrera de Computación Vigente');
    expect(texto).toContain('Instrumento Convenio CONV-2025-014');
    expect(texto).toContain('Vigencia desde 15/01/2025 Vigencia hasta 31/12/2027 Estado de la vigencia Vigente al 05/06/2026');
    expect(texto).toContain('Prácticas vigentes de la entidad');
    expect(vista.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
    expect(texto).toContain('Estudiante Práctica Estado Horas validadas Tutor de la entidad');
    expect(texto).toContain('Este detalle no edita datos.');
    expect(texto).not.toContain('Esta entidad no tiene prácticas vigentes');
    expect(vista.querySelector('a[href="/entidad-receptora/catalogo"]')?.textContent).toContain('Volver al catálogo');
  });

  it('la entidad sin prácticas vigentes muestra el mensaje vacío', async () => {
    const { vista } = await abrir('/entidad-receptora/entidad?e=6');
    const texto = textoDe(vista);
    expect(texto).toContain('GAD Municipal de Catamayo Vigente');
    expect(texto).toContain('0 prácticas vigentes');
    expect(texto).toContain('Esta entidad no tiene prácticas vigentes');
    expect(vista.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(texto).not.toContain('venció el');
  });

  it('la entidad con instrumento vencido y prácticas en curso muestra la advertencia', async () => {
    const { vista } = await abrir('/entidad-receptora/entidad?e=4');
    const texto = textoDe(vista);
    expect(texto).toContain('Agroindustrias del Norte Cía. Ltda. Vencido');
    expect(texto).toContain('El instrumento venció el 31/03/2026 y la entidad aún tiene prácticas en curso. Es solo una consulta: no hay acción disponible.');
    expect(texto).toContain('Vencido al 05/06/2026');
    expect(vista.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
  });

  it('una entidad vigente no muestra la advertencia y la carta de compromiso se rotula como tal', async () => {
    const { vista } = await abrir('/entidad-receptora/entidad?e=2');
    const texto = textoDe(vista);
    expect(texto).toContain('Carta de compromiso CC-2026-003');
    expect(texto).not.toContain('venció el');
    expect(texto).toContain('Comunitaria');
  });

  it('enlaza a las otras entidades y no ofrece botones que modifiquen datos', async () => {
    const { vista } = await abrir('/entidad-receptora/entidad?e=1');
    const enlaces = [...vista.querySelectorAll('a[href^="/entidad-receptora/entidad?e="]')].map((a) => a.textContent?.trim());
    expect(enlaces).toEqual([
      'Universidad Nacional de Loja',
      'Junta Parroquial de San Lucas',
      'Soluciones Informáticas del Sur',
      'Agroindustrias del Norte',
      'GAD Parroquial de Vilcabamba',
      'GAD Municipal de Catamayo',
    ]);
    expect(vista.querySelectorAll('button')).toHaveLength(0);
  });

  it('una entidad inexistente muestra el error y no rompe la pantalla', async () => {
    const { vista } = await abrir('/entidad-receptora/entidad?e=99');
    expect(textoDe(vista)).toContain('No encontrado');
  });
});
