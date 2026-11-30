/// <reference types="vitest/globals" />
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { ConfirmarReporteReal } from './confirmar-reporte-real';
import { textoLegible } from './pruebas';
import { TutorEntidadHttp, type ReporteEntidad } from './tutor-entidad.http';

const REPORTE: ReporteEntidad = {
  id: 9, semana: 5, horas_reportadas: 20, estado: 'validado', fecha_registro: '2026-05-01', devolucion: null, actividades: 'Taller de apoyo', version: 2,
  evidencias: [
    { id: 1, version: 1, nombre: 'v1.pdf', tamano_bytes: 100, descarga: '/api/v1/ev/1/' },
    { id: 2, version: 2, nombre: 'v2.pdf', tamano_bytes: 100, descarga: '/api/v1/ev/2/' },
  ],
  devoluciones: [], confirmacion: null,
};
const CONFIRMADO: ReporteEntidad = { ...REPORTE, confirmacion: { tutor_entidad_id: 5, fecha: '2026-05-02T10:00:00Z' } };

function montar(api: Record<string, unknown>, consulta: Record<string, string> = { r: '9' }) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: TutorEntidadHttp, useValue: api }, { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(consulta) } } }],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const f = TestBed.createComponent(ConfirmarReporteReal);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  const boton = (t: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(t)) as HTMLButtonElement | undefined;
  return { f, el, navegar, boton };
}

describe('ConfirmarReporteReal', () => {
  it('muestra el reporte y las evidencias como texto, la más nueva primero, sin enlaces', () => {
    const api = { reporte: vi.fn().mockReturnValue(of(REPORTE)) };
    const { el } = montar(api);
    expect(api.reporte).toHaveBeenCalledWith(9);
    const t = textoLegible(el);
    expect(t).toContain('Semana 5');
    expect(t).toContain('20 h');
    expect(t).toContain('Validado');
    expect(t).toContain('01/05/2026');
    expect(t).toContain('Taller de apoyo');
    expect(t.indexOf('v2.pdf')).toBeLessThan(t.indexOf('v1.pdf'));
    expect(t).toContain('Versión 2');
    expect(el.querySelectorAll('.files a, dl a')).toHaveLength(0);
  });

  it('sin confirmar: botón Confirmar; un clic envía un POST con el id mostrado y navega con aviso', () => {
    const api = { reporte: vi.fn().mockReturnValue(of(REPORTE)), confirmar: vi.fn().mockReturnValue(of({})) };
    const { boton, navegar } = montar(api);
    boton('Confirmar')!.click();
    expect(api.confirmar).toHaveBeenCalledTimes(1);
    expect(api.confirmar).toHaveBeenCalledWith(9);
    expect(navegar).toHaveBeenCalledWith(['/tutor-entidad/reportes-por-confirmar'], { state: { avisoConfirmacion: expect.objectContaining({ titulo: 'Reporte confirmado.' }) } });
  });

  it('el POST usa el id del reporte devuelto, no el de la URL', () => {
    const api = { reporte: vi.fn().mockReturnValue(of({ ...REPORTE, id: 77 })), confirmar: vi.fn().mockReturnValue(of({})) };
    montar(api, { r: '9' }).boton('Confirmar')!.click();
    expect(api.confirmar).toHaveBeenCalledWith(77);
  });

  it('doble clic mientras el POST está en vuelo envía un solo POST y deshabilita el botón', () => {
    const api = { reporte: vi.fn().mockReturnValue(of(REPORTE)), confirmar: vi.fn().mockReturnValue(new Subject()) };
    const { f, boton } = montar(api);
    const b = boton('Confirmar')!;
    b.click();
    b.click();
    f.detectChanges();
    expect(api.confirmar).toHaveBeenCalledTimes(1);
    expect(boton('Confirmar')!.disabled).toBe(true);
  });

  it('ya confirmado: muestra «Confirmado el» y no hay botón de confirmar', () => {
    const { el, boton } = montar({ reporte: () => of(CONFIRMADO) });
    expect(textoLegible(el)).toContain('Confirmado el 02/05/2026');
    expect(boton('Confirmar')).toBeUndefined();
  });

  it('409 confirmacion_duplicada: vuelve a leer, muestra confirmado con aviso informativo y sin alerta', () => {
    const api = {
      reporte: vi.fn().mockReturnValueOnce(of(REPORTE)).mockReturnValue(of(CONFIRMADO)),
      confirmar: vi.fn().mockReturnValue(throwError(() => new ApiError(409, 'confirmacion_duplicada', 'El reporte ya tiene la confirmación de la entidad.'))),
    };
    const { f, el, boton, navegar } = montar(api);
    boton('Confirmar')!.click();
    f.detectChanges();
    expect(api.reporte).toHaveBeenCalledTimes(2);
    expect(textoLegible(el)).toContain('Este reporte ya estaba confirmado.');
    expect(textoLegible(el)).toContain('Confirmado el 02/05/2026');
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(boton('Confirmar')).toBeUndefined();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('403: mensaje legible en una alerta y se puede reintentar', () => {
    const api = {
      reporte: () => of(REPORTE),
      confirmar: vi.fn().mockReturnValueOnce(throwError(() => new ApiError(403, 'permiso_denegado', 'No tiene permiso para confirmar este reporte.'))).mockReturnValue(of({})),
    };
    const { f, el, boton, navegar } = montar(api);
    boton('Confirmar')!.click();
    f.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('No tiene permiso para confirmar este reporte.');
    expect(boton('Reintentar')!.disabled).toBe(false);
    boton('Reintentar')!.click();
    expect(api.confirmar).toHaveBeenCalledTimes(2);
    expect(navegar).toHaveBeenCalled();
  });

  it('error al leer el reporte: mensaje y Reintentar', () => {
    const reporte = vi.fn().mockReturnValueOnce(throwError(() => new ApiError(404, 'no_encontrado', 'No encontrado.'))).mockReturnValue(of(REPORTE));
    const { f, el, boton } = montar({ reporte });
    expect(textoLegible(el)).toContain('No encontrado.');
    boton('Reintentar')!.click();
    f.detectChanges();
    expect(reporte).toHaveBeenCalledTimes(2);
    expect(textoLegible(el)).toContain('Semana 5');
  });

  it('sin parámetro r no llama al API', () => {
    const api = { reporte: vi.fn() };
    const { el } = montar(api, {});
    expect(api.reporte).not.toHaveBeenCalled();
    expect(textoLegible(el)).toContain('Falta el reporte a confirmar.');
  });
});
