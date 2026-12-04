import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import type { Observable } from 'rxjs';
import { cargando, exito, inicial, type EstadoUi } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Aviso, BarraHoras, Insignia, Kpi, KpiGrid, Tarjeta, Vacio } from '../../shared/ui';
import type { HorasPractica } from '../reportes/reporte.model';
import { idDeParam } from './practica-real.util';
import type { ReporteEstudiante } from './reportes-estudiante.http';
import { ReportesEstudianteHttp } from './reportes-estudiante.http';
import { EstadoPantalla } from './ui/estado-pantalla';

interface DatosResumen {
  horas: HorasPractica;
  devueltos: ReporteEstudiante[];
}

/**
 * E2 real · pestaña «Resumen»: horas de `GET /practicas/{id}/horas/` y reportes devueltos de
 * `GET /practicas/{id}/reportes/`. La ficha ampliada (`?vista=estudiante`) ya la muestra el marco;
 * la semana actual y el rezago frente a lo esperado no están en el contrato y se declaran así.
 */
@Component({
  selector: 'app-practica-resumen-real',
  imports: [RouterLink, Tarjeta, Insignia, Kpi, KpiGrid, BarraHoras, Vacio, Aviso, EstadoPantalla],
  host: { class: 'span-12' },
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let h = e.datos.horas;
      <div class="grilla">
        <app-tarjeta titulo="Avance de horas" sub="Solo cuentan las horas validadas por su tutor académico." [span]="7">
          <div class="cuerpo">
            <app-kpi-grid>
              <app-kpi etiqueta="Validadas" [valor]="h.horas_validadas + ' h'" />
              <app-kpi etiqueta="En revisión" [valor]="h.horas_en_revision + ' h'" />
              <app-kpi etiqueta="Requeridas" [valor]="h.horas_requeridas + ' h'" />
              <app-kpi etiqueta="Faltantes" [valor]="h.horas_faltantes + ' h'" />
            </app-kpi-grid>
            <app-barra-horas [validadas]="h.horas_validadas" [enRevision]="h.horas_en_revision" [requeridas]="h.horas_requeridas" />
            <app-aviso tipo="info">La semana actual y el rezago frente a lo esperado todavía no los ofrece el API.</app-aviso>
          </div>
        </app-tarjeta>

        <app-tarjeta titulo="Pendiente" sub="Reportes devueltos que debe corregir." [span]="5">
          <div class="cuerpo">
            @if (e.datos.devueltos.length) {
              <ul class="pendientes">
                @for (r of e.datos.devueltos; track r.id) {
                  <li>
                    <div class="cabeza">
                      <app-insignia tipo="bad" texto="Devuelto con observación" />
                      <strong>Semana {{ r.semana }}</strong>
                    </div>
                    @if (r.devolucion) {
                      <p><strong>Observación:</strong> {{ r.devolucion.observacion }}</p>
                    }
                    <a class="enlace" routerLink="/estudiante/reporte" [queryParams]="{ p: id(), r: r.id }">Corregir reporte</a>
                  </li>
                }
              </ul>
            } @else {
              <app-vacio titulo="Todo al día" texto="No tiene reportes devueltos." />
            }
            <div class="acciones-fila">
              <a class="boton" routerLink="/estudiante/reportes/nuevo" [queryParams]="{ p: id() }">Nuevo reporte semanal</a>
            </div>
          </div>
        </app-tarjeta>
      </div>
    } @else {
      <app-estado-pantalla [estado]="e" />
    }
  `,
  styleUrl: './pantalla.css',
})
export class PracticaResumenReal {
  private readonly api = inject(ReportesEstudianteHttp);
  private readonly ruta = inject(ActivatedRoute);

  /** Práctica de `?p=`; el marco solo muestra el resumen cuando hay una. */
  private readonly id$ = this.ruta.queryParamMap.pipe(
    map((q) => idDeParam(q.get('p'))),
    distinctUntilChanged(),
  );
  protected readonly id = toSignal(this.id$, { initialValue: null });

  protected readonly estado = toSignal(
    this.id$.pipe(
      switchMap((id): Observable<EstadoUi<DatosResumen>> => {
        if (id === null) return of(inicial<DatosResumen>());
        return combineLatest({ horas: this.api.horas(id), reportes: this.api.reportes(id) }).pipe(
          map(({ horas, reportes }) => exito({ horas, devueltos: reportes.filter((r) => r.estado === 'devuelto') })),
          catchError((error: unknown) => of(estadoDeError<DatosResumen>(error))),
          startWith(cargando<DatosResumen>()),
        );
      }),
    ),
    { initialValue: cargando<DatosResumen>() },
  );
}
