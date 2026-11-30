import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/envelope';
import { formatoFecha } from '../../core/demo';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Insignia, Tarjeta } from '../../shared/ui';
import { idDeParam, insigniaEstado, RUTA_PENDIENTES, type AvisoRevision } from './real.util';
import { TutorAcademicoHttp, type AccionRevision, type ReporteDetalle } from './tutor-academico.http';
import { DecisionReal } from './ui/decision-real';
import { EstadoPantalla } from './ui/estado-pantalla';

/** T2 real · revisar un reporte semanal del API (`?r=<id>`): validar o devolver con observación. */
@Component({
  selector: 'app-revisar-reporte-real',
  imports: [RouterLink, Tarjeta, Insignia, DecisionReal, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let r = e.datos;
      <div class="grilla">
        <app-tarjeta [titulo]="'Reporte semanal: Semana ' + r.semana" [span]="12">
          <dl class="dl">
            <dt>Semana</dt>
            <dd>{{ r.semana }}</dd>
            <dt>Horas</dt>
            <dd>{{ r.horas_reportadas }} h</dd>
            <dt>Estado</dt>
            <dd><app-insignia [tipo]="insignia(r.estado).tipo" [texto]="insignia(r.estado).texto" /></dd>
            <dt>Fecha de registro</dt>
            <dd>{{ fecha(r.fecha_registro) }}</dd>
            <dt>Actividades</dt>
            <dd>{{ r.actividades || 'Sin actividades registradas.' }}</dd>
            <dt>Evidencias</dt>
            <dd>
              @if (r.evidencias.length) {
                <ul class="archivos">
                  @for (ev of r.evidencias; track ev.id) {
                    <li><a class="vinculo" [href]="ev.descarga">{{ ev.nombre }}</a><span class="tam">{{ kb(ev.tamano_bytes) }}</span></li>
                  }
                </ul>
              } @else {
                Sin evidencias adjuntas.
              }
            </dd>
          </dl>
          @if (devolucion(r); as d) {
            <blockquote class="cita"><strong>Devolución anterior:</strong> {{ d }}</blockquote>
          }
        </app-tarjeta>
        @if (r.estado === 'en_revision') {
          <app-decision-real [ejecutar]="ejecutar" (decidida)="alDecidir($event, r)" />
        }
        <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
      </div>
    } @else {
      <app-estado-pantalla [estado]="e" />
      @if (e.tipo !== 'cargando') {
        <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
      }
    }
  `,
  styleUrl: './pantalla.css',
})
export class RevisarReporteReal {
  private readonly api = inject(TutorAcademicoHttp);
  private readonly router = inject(Router);
  private readonly id = idDeParam(inject(ActivatedRoute).snapshot.queryParamMap.get('r'));

  protected readonly pendientes = RUTA_PENDIENTES;
  protected readonly estado = signal<EstadoUi<ReporteDetalle>>(cargando());
  protected readonly insignia = insigniaEstado;
  protected readonly fecha = (f: string) => (f ? formatoFecha(f.slice(0, 10)) : '—');
  protected readonly ejecutar = (accion: AccionRevision, obs: string) => this.api.decidirReporte(this.id!, accion, obs);

  constructor() {
    if (this.id === null) {
      this.estado.set(estadoDeError(new ApiError(400, 'validacion', 'Falta el reporte a revisar.')));
      return;
    }
    this.api.reporte(this.id).subscribe({
      next: (r) => this.estado.set(exito(r)),
      error: (e: unknown) => this.estado.set(estadoDeError(e)),
    });
  }

  protected kb(bytes: number): string {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  protected devolucion(r: ReporteDetalle): string {
    const d = r.devolucion as { observacion?: string } | string | null;
    return typeof d === 'string' ? d : (d?.observacion ?? '');
  }

  protected alDecidir(accion: AccionRevision, r: ReporteDetalle): void {
    const aviso: AvisoRevision =
      accion === 'validar'
        ? { titulo: 'Reporte validado.', texto: `Sus ${r.horas_reportadas} h de la semana ${r.semana} ya cuentan como horas validadas de la práctica.` }
        : { titulo: 'Reporte devuelto con observación.', texto: `El estudiante verá la observación y podrá corregir el reporte de la semana ${r.semana} y reenviarlo.` };
    void this.router.navigate([RUTA_PENDIENTES], { state: { avisoRevision: aviso } });
  }
}
