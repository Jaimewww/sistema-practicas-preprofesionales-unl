import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, distinctUntilChanged, EMPTY, map, of, switchMap } from 'rxjs';
import { formatoFecha } from '../../core/demo';
import { estadoDeError } from '../../core/errores';
import { inicial, type EstadoUi } from '../../core/estado-ui';
import { Aviso, Pasos, Tarjeta, type PasoItem } from '../../shared/ui';
import { aEstado } from './director.util';
import { DirectorHistorialHttp, type HistorialEvento } from './director-historial.http';
import { EstadoPantalla } from './ui/estado-pantalla';

/** `?p=` como ID positivo; en modo real no se inventa el cierre 8 del demo. */
function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}

/** D2 real · historial persistido de una práctica, sin fallback mock. */
@Component({
  selector: 'app-cierre-historial-real',
  imports: [Tarjeta, Aviso, Pasos, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      <div class="grilla">
        <app-tarjeta [titulo]="'Historial de la práctica #' + practicaId()" [span]="12">
          <app-aviso tipo="info">Solo lectura: cada cambio conserva el estado anterior y el nuevo, quién lo hizo y cuándo (RF-10). El director únicamente consulta.</app-aviso>
          <div class="tabla-marco">
            <table class="tbl">
              <caption class="sr-only">Cambios de estado persistidos de la práctica</caption>
              <thead>
                <tr><th scope="col">Estado anterior</th><th scope="col">Estado nuevo</th><th scope="col">Quién</th><th scope="col">Cuándo</th><th scope="col">Motivo</th></tr>
              </thead>
              <tbody>
                @for (h of e.datos; track $index) {
                  <tr>
                    <td>{{ h.estado_anterior_display || '—' }}</td>
                    <td><strong>{{ h.estado_nuevo_display }}</strong></td>
                    <td>{{ h.autor }}</td>
                    <td>{{ fecha(h.fecha) }}</td>
                    <td>{{ h.motivo || '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-tarjeta>
        <app-tarjeta titulo="Línea de seguimiento" [span]="12">
          <app-pasos [pasos]="pasos(e.datos)" />
        </app-tarjeta>
      </div>
    } @else if (e.tipo === 'inicial') {
      <app-tarjeta titulo="Historial de prácticas" [span]="12">
        <p>Elegí una práctica para consultar su historial real.</p>
      </app-tarjeta>
    } @else {
      <app-estado-pantalla [estado]="e" />
    }
  `,
  styleUrl: './pantalla.css',
})
export class CierreHistorialReal {
  private readonly api = inject(DirectorHistorialHttp);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly estado = signal<EstadoUi<HistorialEvento[]>>(inicial());
  protected readonly practicaId = signal<number | null>(idDeParam(this.ruta.snapshot.queryParamMap.get('p')));

  constructor() {
    this.ruta.queryParamMap
      .pipe(
        map((q) => idDeParam(q.get('p'))),
        distinctUntilChanged(),
        switchMap((id) => {
          this.practicaId.set(id);
          if (id === null) {
            this.estado.set(inicial());
            return EMPTY;
          }
          return aEstado(this.api.listar(id), (eventos) => eventos.length === 0);
        }),
        takeUntilDestroyed(),
      )
      .subscribe((estado) => this.estado.set(estado));
  }

  protected fecha(iso: string): string {
    return formatoFecha(iso.slice(0, 10));
  }

  protected pasos(eventos: HistorialEvento[]): PasoItem[] {
    return eventos.map((evento) => ({
      estado: 'done',
      titulo: evento.estado_nuevo_display,
      detalle: `${evento.autor} · ${this.fecha(evento.fecha)}`,
    }));
  }
}
