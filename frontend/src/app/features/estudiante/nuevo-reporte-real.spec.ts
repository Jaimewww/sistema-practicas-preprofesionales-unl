/// <reference types="vitest/globals" />
import { of, Subject, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { NuevoReporteReal } from './nuevo-reporte-real';
import { adjuntar, boton, montarReal, pdf } from './pruebas';

/** E4 real: registrar un reporte semanal con actividades y PDF por `POST /practicas/{id}/reportes/`. */
describe('NuevoReporteReal', () => {
  const CREADO = { id: 11, practica_id: 2, semana: 3, horas_reportadas: 20, estado: 'en_revision', requiere_revision: false, fecha_registro: '2026-11-30T10:00:00Z' };
  const montar = (api = { crear: vi.fn().mockReturnValue(of(CREADO)) }) => ({ api, ...montarReal(NuevoReporteReal, { p: '2' }, api) });

  function llenar(el: HTMLElement, datos: { semana?: string; horas?: string; actividades?: string; archivos?: File[] }) {
    const escribir = (selector: string, valor: string) => {
      const campo = el.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
    };
    escribir('#semana', datos.semana ?? '3');
    escribir('#horas', datos.horas ?? '20');
    escribir('#actividades', datos.actividades ?? 'Levantamiento de requisitos');
    adjuntar(el.querySelector('#evidencias') as HTMLInputElement, datos.archivos ?? [pdf('semana3.pdf')]);
  }
  const enviar = (f: { detectChanges: () => void }, el: HTMLElement) => {
    boton(el, 'Enviar a revisión')!.click();
    f.detectChanges();
  };

  it('con datos válidos envía el multipart por crear y confirma el envío', () => {
    const { api, f, el } = montar();
    const archivo = pdf('semana3.pdf');
    llenar(el, { archivos: [archivo] });
    enviar(f, el);
    expect(api.crear).toHaveBeenCalledWith(2, { semana: 3, horas_reportadas: 20, actividades: 'Levantamiento de requisitos', evidencias: [archivo] });
    expect(el.textContent).toContain('Reporte de la semana 3 enviado');
    expect(el.querySelector('a[href="/estudiante/reporte?p=2&r=11"]')).not.toBeNull();
  });

  const invalidos: [string, Parameters<typeof llenar>[1], string, string][] = [
    ['un archivo que no es PDF', { archivos: [pdf('foto.png', 10, 'image/png')] }, 'evidencias', 'Solo se aceptan archivos PDF.'],
    ['un PDF de más de 5 MB', { archivos: [pdf('grande.pdf', 5 * 1024 * 1024 + 1)] }, 'evidencias', 'Cada PDF puede pesar hasta 5 MB.'],
    ['ningún archivo', { archivos: [] }, 'evidencias', 'Adjunte al menos un archivo PDF.'],
    ['actividades vacías', { actividades: '   ' }, 'actividades', 'Describa las actividades realizadas en la semana.'],
  ];
  for (const [caso, datos, campo, mensaje] of invalidos) {
    it(`rechaza ${caso} sin llamar al API`, () => {
      const { api, f, el } = montar();
      llenar(el, datos);
      enviar(f, el);
      expect(api.crear).not.toHaveBeenCalled();
      expect(el.querySelector(`#error-${campo}`)?.textContent).toContain(mensaje);
    });
  }

  it('un 400 del API muestra el error junto a su campo', () => {
    const invalido = new ApiError(400, 'validacion', 'Datos inválidos.', { horas_reportadas: ['En ayudantías se reportan hasta 10 horas por semana.'] });
    const { api, f, el } = montar({ crear: vi.fn().mockReturnValue(throwError(() => invalido)) });
    llenar(el, {});
    enviar(f, el);
    expect(api.crear).toHaveBeenCalled();
    expect(el.querySelector('#error-horas_reportadas')?.textContent).toContain('En ayudantías se reportan hasta 10 horas por semana.');
  });

  it('un 409 del API muestra su mensaje y conserva el formulario', () => {
    const conflicto = new ApiError(409, 'semana_duplicada', 'Ya existe un reporte para esa semana.');
    const { f, el } = montar({ crear: vi.fn().mockReturnValue(throwError(() => conflicto)) });
    llenar(el, {});
    enviar(f, el);
    expect(el.textContent).toContain('Ya existe un reporte para esa semana.');
    expect(boton(el, 'Enviar a revisión')).toBeDefined();
  });

  it('si cambia ?p= en la misma ruta, limpia el formulario y envía a la práctica nueva', () => {
    const { api, f, el, navegar } = montar();
    llenar(el, {});
    enviar(f, el);
    expect(el.textContent).toContain('Reporte de la semana 3 enviado');
    navegar({ p: '5' });
    expect(el.textContent).not.toContain('enviado');
    expect((el.querySelector('#semana') as HTMLInputElement).value).toBe('');
    llenar(el, {});
    enviar(f, el);
    expect(api.crear).toHaveBeenLastCalledWith(5, expect.anything());
    expect(el.querySelector('a[href="/estudiante/reporte?p=5&r=11"]')).not.toBeNull();
  });

  it('la respuesta de un envío a la práctica anterior no se muestra tras cambiar ?p=', () => {
    const respuesta = new Subject<typeof CREADO>();
    const { f, el, navegar } = montar({ crear: vi.fn().mockReturnValue(respuesta) });
    llenar(el, {});
    enviar(f, el);
    navegar({ p: '5' });
    respuesta.next(CREADO);
    f.detectChanges();
    expect(el.textContent).not.toContain('enviado');
    expect(boton(el, 'Enviar a revisión')?.disabled).toBe(false);
  });

  it('sin ?p= no ofrece el formulario', () => {
    const api = { crear: vi.fn() };
    const { el } = montarReal(NuevoReporteReal, {}, api);
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).toContain('Elegí una práctica');
  });
});
