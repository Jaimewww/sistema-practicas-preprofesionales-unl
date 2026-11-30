import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { cargando } from '../../core/estado-ui';
import { Aviso, Kpi, KpiGrid, Tarjeta } from '../../shared/ui';
import { AnalistaApi } from './analista.api';
import type { FilaGeneral } from './analista.model';
import { aEstado } from './analista.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/** A0 · Tablero del analista (DVS): resumen entre carreras, en solo lectura. */
@Component({
  selector: 'app-tablero-analista',
  imports: [RouterLink, Tarjeta, Kpi, KpiGrid, Aviso, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let aprobados = contar(e.datos, 'aprobada');
      <div class="grilla">
        <div class="span-12">
          <app-kpi-grid>
            <app-kpi etiqueta="Componentes cerrados" [valor]="e.datos.length" nota="Computación, Electrónica y Agroforestal" />
            <app-kpi etiqueta="Aprobados" [valor]="aprobados" nota="Resultado de la evaluación final" />
            <app-kpi etiqueta="No aprobados" [valor]="e.datos.length - aprobados" [alerta]="true" />
            <app-kpi etiqueta="Carreras" [valor]="carreras(e.datos)" nota="Todas las carreras de la DVS" />
          </app-kpi-grid>
        </div>
        <app-tarjeta titulo="Consolidado general" sub="Filtros por período y componente; exportación UTF-8 con fechas ISO 8601 (RNF-10)." [span]="8">
          <p class="texto">Horas y resultado por estudiante y componente, entre carreras. Solo consulta.</p>
          <div class="acciones-fila">
            <a class="boton" routerLink="/analista/consolidado">
              Abrir el consolidado
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
            <a class="boton-secundario" routerLink="/analista/exportacion">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 20h16" /></svg>
              Exportar CSV
            </a>
          </div>
        </app-tarjeta>
        <app-tarjeta titulo="Alcance" [span]="4">
          <app-aviso tipo="info">Solo consulta: no se edita ninguna práctica desde esta vista.</app-aviso>
        </app-tarjeta>
      </div>
    } @else {
      <app-estado-pantalla [estado]="e" vacioTitulo="Aún no hay prácticas cerradas" vacioTexto="Cuando se cierren prácticas aparecerán aquí." />
    }
  `,
  styleUrl: './pantalla.css',
})
export class TableroAnalista {
  private readonly api = inject(AnalistaApi);
  protected readonly estado = toSignal(aEstado(this.api.consolidado(), (l) => l.length === 0), { initialValue: cargando<FilaGeneral[]>() });

  protected contar = (lista: FilaGeneral[], resultado: string): number => lista.filter((f) => f.resultado === resultado).length;
  protected carreras = (lista: FilaGeneral[]): number => new Set(lista.map((f) => f.carrera)).size;
}
