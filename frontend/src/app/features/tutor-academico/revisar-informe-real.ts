import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/envelope';
import { formatoFecha } from '../../core/demo';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Aviso, Insignia, Tarjeta } from '../../shared/ui';
import { idDeInforme, idDeParam, insigniaEstado, RUTA_PENDIENTES, type AvisoRevision } from './real.util';
import { TutorAcademicoHttp, type AccionRevision, type InformeDetalle } from './tutor-academico.http';
import { DecisionReal } from './ui/decision-real';
import { EstadoPantalla } from './ui/estado-pantalla';

/**
 * T2 real · revisar el informe final (`?r=informe-<id>&p=<práctica>`). El API solo lee el informe
 * por práctica (`GET /practicas/<p>/informe-final/`), así que `p` es obligatorio; `r` identifica la
 * versión en cola y se contrasta con la última que devuelve el API.
 */
@Component({
  selector: 'app-revisar-informe-real',
  imports: [RouterLink, Tarjeta, Insignia, Aviso, DecisionReal, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let r = e.datos;
      <div class="grilla">
        <app-tarjeta [titulo]="'Informe final: versión ' + r.version" [span]="12">
          <dl class="dl">
            <dt>Versión</dt>
            <dd>{{ r.version }}</dd>
            <dt>Estado</dt>
            <dd><app-insignia [tipo]="insignia(r.estado).tipo" [texto]="insignia(r.estado).texto" /></dd>
            <dt>Fecha</dt>
            <dd>{{ r.fecha ? fecha(r.fecha) : '—' }}</dd>
          </dl>
          @if (devolucion(r); as d) {
            <blockquote class="cita"><strong>Devolución anterior:</strong> {{ d }}</blockquote>
          }
        </app-tarjeta>
        @if (cambio(r); as c) {
          <app-aviso class="span-12" tipo="warn">
            <strong>El pendiente cambió:</strong> este informe ya tiene una versión más reciente que la de la cola. Vuelve a la cola para revisar la versión actual.
            La cola refería al informe {{ c }}; se muestra el informe {{ r.id }} (versión {{ r.version }}).
            <a class="vinculo" [routerLink]="pendientes">Volver a pendientes de revisión</a>
          </app-aviso>
        }
        @if (r.estado === 'en_revision') {
          <app-decision-real [ejecutar]="ejecutar" [deshabilitada]="!!cambio(r)" (decidida)="alDecidir($event, r)" />
        }
        <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
      </div>
    } @else if (e.tipo === 'vacio') {
      <app-estado-pantalla [estado]="e" vacioTitulo="Esta práctica todavía no tiene informe final" vacioTexto="No hay un informe que revisar." />
      <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
    } @else {
      <app-estado-pantalla [estado]="e" />
      @if (e.tipo !== 'cargando') {
        <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
      }
    }
  `,
  styleUrl: './pantalla.css',
})
export class RevisarInformeReal {
  private readonly api = inject(TutorAcademicoHttp);
  private readonly router = inject(Router);
  private readonly consulta = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly practica = idDeParam(this.consulta.get('p'));
  private readonly id = idDeInforme(this.consulta.get('r'));

  protected readonly pendientes = RUTA_PENDIENTES;
  protected readonly estado = signal<EstadoUi<InformeDetalle>>(cargando());
  protected readonly insignia = insigniaEstado;
  protected readonly fecha = (f: string) => formatoFecha(f.slice(0, 10));
  protected readonly ejecutar = (accion: AccionRevision, obs: string) => this.api.decidirInforme(this.informe!.id, accion, obs);
  private informe: InformeDetalle | null = null;

  constructor() {
    if (this.practica === null) {
      this.estado.set(estadoDeError(new ApiError(400, 'validacion', 'Falta la práctica del informe a revisar.')));
      return;
    }
    this.api.informe(this.practica).subscribe({
      next: (r) => {
        this.informe = r;
        this.estado.set(exito(r));
      },
      error: (e: unknown) => this.estado.set(e && (e as { status?: number }).status === 404 ? { tipo: 'vacio' } : estadoDeError(e)),
    });
  }

  /** La cola apunta a otro informe que el mostrado (p. ej. se reenvió y la cola quedó vieja). */
  protected cambio(r: InformeDetalle): number | null {
    if (this.id === null || this.id === r.id) return null;
    return this.id;
  }

  protected devolucion(r: InformeDetalle): string {
    const d = r.devolucion as { observacion?: string } | string | null;
    return typeof d === 'string' ? d : (d?.observacion ?? '');
  }

  protected alDecidir(accion: AccionRevision, r: InformeDetalle): void {
    const aviso: AvisoRevision =
      accion === 'validar'
        ? { titulo: 'Informe final validado.', texto: `La versión ${r.version} del informe quedó validada.` }
        : { titulo: 'Informe final devuelto con observación.', texto: `El estudiante verá la observación y podrá presentar una nueva versión del informe.` };
    void this.router.navigate([RUTA_PENDIENTES], { state: { avisoRevision: aviso } });
  }
}
