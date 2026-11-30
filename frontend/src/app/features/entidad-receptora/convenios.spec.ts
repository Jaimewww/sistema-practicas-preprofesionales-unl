import { abrir, textoDe } from './pruebas';

describe('Convenios y cartas de compromiso (N2)', () => {
  it('rotula cada fila «Fuera del MVP — proyecto R» y lista los 6 documentos', async () => {
    const { vista } = await abrir('/entidad-receptora/convenios');
    const texto = textoDe(vista);
    expect(texto).toContain('6 documentos');
    expect(texto).toContain('solo de consulta');
    expect(texto).toContain('no ofrece registro, edición ni firma.');
    expect(texto).toContain('Universidad Nacional de Loja - Carrera de Computación Convenio CONV-2025-014 15/01/2025 hasta 31/12/2027 Aprobado Fuera del MVP — proyecto R');
    expect(texto).toContain('Carta de compromiso CC-2026-011 20/01/2026 hasta 19/01/2027 Pendiente de aprobación');
    const filas = vista.querySelectorAll('tbody tr');
    expect(filas).toHaveLength(6);
    for (const fila of Array.from(filas)) expect(fila.textContent).toContain('Fuera del MVP — proyecto R');
  });

  it('no ofrece crear, editar ni firmar', async () => {
    const { vista } = await abrir('/entidad-receptora/convenios');
    expect(vista.querySelectorAll('button')).toHaveLength(0);
    const acciones = [...vista.querySelectorAll('a, button, [role="button"], input[type="submit"]')].map((x) => x.textContent?.trim()).join(' ');
    expect(acciones).not.toMatch(/crear|nuev|agregar|registrar|editar|firmar|subir/i);
  });
});
