import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HOY, PERIODO, PERIODO_ANTERIOR } from '../../core/demo';
import type { TipoPractica } from '../../core/demo';
import { cargando } from '../../core/estado-ui';
import { Aviso, Contador, Tarjeta } from '../../shared/ui';
import { AnalistaApi } from './analista.api';
import type { FilaGeneral } from './analista.model';
import { aEstado, filtrar, resumenFiltros } from './analista.util';
import { construirCsv, cuerpoCsv, descargarCsv } from './csv.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/** A2 · Exportación del consolidado a CSV (UTF-8, fechas ISO 8601), solo con las filas filtradas. */
@Component({
  selector: 'app-exportacion',
  imports: [FormsModule, RouterLink, Aviso, Contador, Tarjeta, EstadoPantalla],
  templateUrl: './exportacion.html',
  styleUrl: './pantalla.css',
})
export class Exportacion {
  private readonly api = inject(AnalistaApi);
  protected readonly estado = toSignal(aEstado(this.api.consolidado()), { initialValue: cargando<FilaGeneral[]>() });
  protected readonly periodo = signal('');
  protected readonly componente = signal<TipoPractica | ''>('');
  protected readonly horasMinimas = signal(0);
  protected readonly generado = signal('');

  protected readonly filtro = computed(() => ({ periodo: this.periodo(), componente: this.componente(), horasMinimas: this.horasMinimas() ?? 0 }));
  /** Solo las filas filtradas: lo mismo que se exporta. */
  protected readonly visibles = computed(() => {
    const e = this.estado();
    return e.tipo === 'exito' ? filtrar(e.datos, this.filtro()) : [];
  });
  protected readonly previa = computed(() => cuerpoCsv(this.visibles().slice(0, 6)));
  protected readonly aplicados = computed(() => resumenFiltros(this.filtro()));
  protected readonly nombre = `consolidado-general-${HOY}.csv`;
  protected readonly periodos = [PERIODO, PERIODO_ANTERIOR];

  protected valor(evento: Event): string {
    return (evento.target as HTMLSelectElement).value;
  }

  protected cambiar(): void {
    this.generado.set('');
  }

  protected descargar(): void {
    const filas = this.visibles();
    if (!filas.length) return;
    descargarCsv(this.nombre, construirCsv(filas));
    this.generado.set(`Archivo ${this.nombre} generado con ${filas.length} filas.`);
  }
}
