import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import type { Observable } from 'rxjs';
import { cargando, exito, inicial, type EstadoUi } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Insignia, Kpi, KpiGrid, Tarjeta, Vacio } from '../../shared/ui';
import type { HorasPractica } from '../reportes/reporte.model';
import { textoReporte, tipoReporte } from './estudiante.util';
import type { ReporteEstudiante } from './reportes-estudiante.http';
import { ReportesEstudianteHttp } from './reportes-estudiante.http';
import { EstadoPantalla } from './ui/estado-pantalla';

/** `?p=` como id positivo; `null` cuando falta: en modo real no se inventa la práctica 1 del demo. */
function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}

interface DatosReportes {
  reportes: ReporteEstudiante[];
  horas: HorasPractica;
}

/**
 * E2 real · pestaña «Reportes semanales» (C-03): los reportes de la práctica de `?p=` y el
 * resumen de horas, desde `GET /practicas/{id}/reportes/` y `GET /practicas/{id}/horas/`.
 */
@Component({
  selector: 'app-practica-reportes-real',
  imports: [RouterLink, Tarjeta, Insignia, Kpi, KpiGrid, Vacio, EstadoPantalla],
  host: { class: 'span-12' },
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let h = e.datos.horas;
      <div class="grilla">
        <app-tarjeta titulo="Reportes semanales" sub="Solo las horas validadas cuentan para su avance." [span]="12">
          <app-kpi-grid>
            <app-kpi etiqueta="Horas validadas" [valor]="h.horas_validadas" />
            <app-kpi etiqueta="En revisión" [valor]="h.horas_en_revision" />
            <app-kpi etiqueta="Horas requeridas" [valor]="h.horas_requeridas" />
            <app-kpi etiqueta="Faltantes" [valor]="h.horas_faltantes" />
          </app-kpi-grid>
          <div class="cuerpo">
            @if (e.datos.reportes.length) {
              <ul class="pendientes">
                @for (r of e.datos.reportes; track r.id) {
                  <li class="insignias">
                    <strong>Semana {{ r.semana }}</strong>
                    <span>{{ r.horas_reportadas }} h</span>
                    <app-insignia [tipo]="tipoReporte(r.estado)" [texto]="textoReporte(r.estado, true)" />
                    <a class="enlace" routerLink="/estudiante/reporte" [queryParams]="{ p: id(), r: r.id }">
                      {{ r.estado === 'devuelto' ? 'Corregir' : 'Ver' }}
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <app-vacio titulo="Aún no hay reportes semanales" texto="Registre las horas de su primera semana." />
            }
            <p>
              <a class="boton" routerLink="/estudiante/reportes/nuevo" [queryParams]="{ p: id() }">Nuevo reporte semanal</a>
            </p>
          </div>
        </app-tarjeta>
      </div>
    } @else if (e.tipo === 'inicial') {
      <app-tarjeta titulo="Reportes semanales">
        <div class="cuerpo">
          <p class="texto">Elegí una práctica para ver sus reportes semanales.</p>
          <a class="boton" routerLink="/estudiante/plan">Elegir la práctica</a>
        </div>
      </app-tarjeta>
    } @else {
      <app-estado-pantalla [estado]="e" />
    }
  `,
  styleUrl: './pantalla.css',
})
export class PracticaReportesReal {
  private readonly api = inject(ReportesEstudianteHttp);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly tipoReporte = tipoReporte;
  protected readonly textoReporte = textoReporte;
  /** Práctica elegida por `?p=`; `null` mientras no haya una. */
  protected readonly id = signal<number | null>(null);

  protected readonly estado = toSignal(
    this.ruta.queryParamMap.pipe(
      map((q) => idDeParam(q.get('p'))),
      distinctUntilChanged(),
      switchMap((id): Observable<EstadoUi<DatosReportes>> => {
        this.id.set(id);
        if (id === null) return of(inicial<DatosReportes>());
        return combineLatest({ reportes: this.api.reportes(id), horas: this.api.horas(id) }).pipe(
          map((datos) => exito(datos)),
          catchError((error: unknown) => of(estadoDeError<DatosReportes>(error))),
          startWith(cargando<DatosReportes>()),
        );
      }),
    ),
    { initialValue: cargando<DatosReportes>() },
  );
}
