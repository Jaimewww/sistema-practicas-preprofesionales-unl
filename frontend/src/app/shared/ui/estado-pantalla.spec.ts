import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../core/api/envelope';
import { cargando, exito, vacio, type EstadoUi } from '../../core/estado-ui';
import { EstadoPantalla } from './estado-pantalla';

function pintar(estado: EstadoUi<unknown>, entradas: Record<string, string> = {}): HTMLElement {
  const fixture = TestBed.createComponent(EstadoPantalla);
  fixture.componentRef.setInput('estado', estado);
  for (const [clave, valor] of Object.entries(entradas)) {
    fixture.componentRef.setInput(clave, valor);
  }
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('EstadoPantalla', () => {
  it('«cargando» se anuncia como estado', () => {
    const el = pintar(cargando());
    const estado = el.querySelector('[role="status"]');
    expect(estado?.textContent).toContain('Cargando…');
  });

  it('«vacio» muestra app-vacio con el título y el texto dados', () => {
    const el = pintar(vacio(), {
      vacioTitulo: 'Sin reportes',
      vacioTexto: 'Aún no registra reportes.',
    });
    const caja = el.querySelector('app-vacio');
    expect(caja?.querySelector('strong')?.textContent).toBe('Sin reportes');
    expect(caja?.textContent).toContain('Aún no registra reportes.');
  });

  it('«vacio» usa «Sin datos» como título por defecto', () => {
    const el = pintar(vacio());
    expect(el.querySelector('app-vacio strong')?.textContent).toBe('Sin datos');
  });

  it('«error» muestra el mensaje dentro de una alerta', () => {
    const el = pintar({
      tipo: 'error',
      error: new ApiError(500, 'error_servidor', 'técnico'),
      mensaje: 'No se pudo cargar.',
    });
    const alerta = el.querySelector('[role="alert"]');
    expect(alerta?.textContent).toContain('No se pudo cargar.');
  });

  it('«exito» no pinta nada', () => {
    const el = pintar(exito({ id: 1 }));
    expect(el.textContent?.trim()).toBe('');
    expect(el.children.length).toBe(0);
  });
});
