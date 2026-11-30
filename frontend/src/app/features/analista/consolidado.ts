import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PERIODO, PERIODO_ANTERIOR, formatoFecha } from '../../core/demo';
import type { TipoPractica } from '../../core/demo';
import { cargando } from '../../core/estado-ui';
import { Contador, Insignia, Tarjeta, Vacio } from '../../shared/ui';
import { AnalistaApi } from './analista.api';
import type { FilaGeneral } from './analista.model';
import { aEstado, filtrar, textoComponente, textoResultado, tipoResultado } from './analista.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/** A1 · Consolidado general entre carreras, con filtros reales y solo lectura. */
@Component({
  selector: 'app-consolidado',
  imports: [FormsModule, RouterLink, Contador, Insignia, Tarjeta, Vacio, EstadoPantalla],
  templateUrl: './consolidado.html',
  styleUrl: './pantalla.css',
})
export class Consolidado {
  private readonly api = inject(AnalistaApi);
  protected readonly estado = toSignal(aEstado(this.api.consolidado()), { initialValue: cargando<FilaGeneral[]>() });
  protected readonly periodo = signal('');
  protected readonly componente = signal<TipoPractica | ''>('');
  protected readonly horasMinimas = signal(0);

  protected readonly visibles = computed(() => {
    const e = this.estado();
    return e.tipo === 'exito' ? filtrar(e.datos, { periodo: this.periodo(), componente: this.componente(), horasMinimas: this.horasMinimas() ?? 0 }) : [];
  });

  protected readonly periodos = [PERIODO, PERIODO_ANTERIOR];
  protected readonly textoComponente = textoComponente;
  protected readonly textoResultado = textoResultado;
  protected readonly tipoResultado = tipoResultado;
  protected readonly formatoFecha = formatoFecha;

  protected valor(evento: Event): string {
    return (evento.target as HTMLSelectElement).value;
  }

  protected limpiar(): void {
    this.periodo.set('');
    this.componente.set('');
    this.horasMinimas.set(0);
  }
}
