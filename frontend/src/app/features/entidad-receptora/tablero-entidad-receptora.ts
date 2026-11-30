import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { cargando } from '../../core/estado-ui';
import { Aviso, Insignia, Kpi, KpiGrid, Tarjeta } from '../../shared/ui';
import { EntidadReceptoraApi } from './entidad-receptora.api';
import type { FilaEntidad } from './entidad-receptora.model';
import { aEstado, fechaCorta, instrumentoConReferencia, textoVigencia, tipoVigencia } from './entidad-receptora.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/** N0 · Tablero de la entidad receptora: resumen del catálogo y entidades a revisar, en solo lectura. */
@Component({
  selector: 'app-tablero-entidad-receptora',
  imports: [RouterLink, Tarjeta, Insignia, Kpi, KpiGrid, Aviso, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let vigentes = contarVigentes(e.datos);
      <div class="grilla">
        <div class="span-12">
          <app-kpi-grid>
            <app-kpi etiqueta="Entidades" [valor]="e.datos.length" nota="En el catálogo" />
            <app-kpi etiqueta="Instrumento vigente" [valor]="vigentes" nota="Convenio o carta de compromiso" />
            <app-kpi etiqueta="Instrumento vencido" [valor]="e.datos.length - vigentes" nota="Con prácticas aún en curso" [alerta]="true" />
            <app-kpi etiqueta="Prácticas vigentes" [valor]="practicas(e.datos)" nota="Asignadas, en curso, revisión final o suspendidas" />
          </app-kpi-grid>
        </div>
        <app-tarjeta titulo="Para revisar" sub="Vencido, pendiente de aprobación y sin prácticas vigentes." [span]="8">
          <ul class="lista-lineas">
            @for (f of paraRevisar(e.datos); track f.entidad.id) {
              <li>
                <div>
                  <strong>
                    <a [routerLink]="['/entidad-receptora/entidad']" [queryParams]="{ e: f.entidad.id }">{{ f.entidad.nombre }}</a>
                  </strong>
                  <small>{{ instrumento(f) }} · hasta {{ fecha(f.entidad.vigenciaHasta) }}</small>
                </div>
                <app-insignia [tipo]="tipoVigencia(f.vigente)" [texto]="textoVigencia(f.vigente)" />
              </li>
            }
          </ul>
          <div class="acciones-fila">
            <a class="boton" routerLink="/entidad-receptora/catalogo">
              Ver el catálogo
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
            <a class="boton-secundario" routerLink="/entidad-receptora/convenios">Convenios y cartas</a>
          </div>
        </app-tarjeta>
        <app-tarjeta titulo="Solo consulta" [span]="4">
          <app-aviso tipo="info">La gestión de convenios y cartas de compromiso corresponde al proyecto R: aquí no se crea, edita ni firma nada.</app-aviso>
        </app-tarjeta>
      </div>
    } @else {
      <app-estado-pantalla [estado]="e" vacioTitulo="Aún no hay entidades" vacioTexto="Cuando existan entidades receptoras las verá aquí." />
    }
  `,
  styleUrl: './pantalla.css',
})
export class TableroEntidadReceptora {
  private readonly api = inject(EntidadReceptoraApi);
  protected readonly estado = toSignal(aEstado(this.api.entidades(), (lista) => lista.length === 0), { initialValue: cargando<FilaEntidad[]>() });

  protected readonly tipoVigencia = tipoVigencia;
  protected readonly textoVigencia = textoVigencia;
  protected readonly fecha = fechaCorta;
  protected readonly instrumento = (f: FilaEntidad): string => instrumentoConReferencia(f.entidad);

  protected contarVigentes = (lista: FilaEntidad[]): number => lista.filter((f) => f.vigente).length;
  protected practicas = (lista: FilaEntidad[]): number => lista.reduce((suma, f) => suma + f.practicasVigentes, 0);
  /** Vencidas, pendientes de aprobación o sin prácticas vigentes. */
  protected paraRevisar = (lista: FilaEntidad[]): FilaEntidad[] =>
    lista.filter((f) => !f.vigente || f.entidad.estadoAprobacion === 'pendiente' || f.practicasVigentes === 0);
}
