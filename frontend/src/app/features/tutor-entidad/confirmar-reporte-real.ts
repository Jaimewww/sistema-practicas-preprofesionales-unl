import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/envelope';
import { formatoFecha } from '../../core/demo';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito } from '../../core/estado-ui';
import { estadoDeError, mensajeDeError } from '../../core/errores';
import { aApiError } from '../../core/api/api-error.interceptor';
import { Aviso, Insignia, Tarjeta } from '../../shared/ui';
import { idDeParam, insigniaReporte, RUTA_POR_CONFIRMAR, type AvisoConfirmacion } from './real.util';
import { TutorEntidadHttp, type EvidenciaEntidad, type ReporteEntidad } from './tutor-entidad.http';
import { EstadoPantalla } from './ui/estado-pantalla';

/** R3 real · confirmar un reporte semanal (`?r=<id>`). Las evidencias son texto: la descarga queda fuera de este corte. */
@Component({
  selector: 'app-confirmar-reporte-real',
  imports: [RouterLink, Tarjeta, Insignia, Aviso, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let r = e.datos;
      <div class="grilla">
        @if (info()) {
          <app-aviso class="span-12" tipo="info">{{ info() }}</app-aviso>
        }
        <app-tarjeta [titulo]="'Reporte semanal: Semana ' + r.semana" [span]="8">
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
                <ul class="files">
                  @for (ev of ordenadas(r); track ev.id) {
                    <li><span>{{ ev.nombre }}</span> <span class="sz">Versión {{ ev.version }}</span></li>
                  }
                </ul>
              } @else {
                Sin evidencias adjuntas.
              }
            </dd>
          </dl>
        </app-tarjeta>
        <app-tarjeta titulo="Confirmación" [span]="4">
          <div class="cuerpo">
            @if (r.confirmacion; as c) {
              <app-insignia tipo="ok" [texto]="'Confirmado el ' + fecha(c.fecha)" />
            } @else {
              <p class="titulo-aviso">Confirme que el practicante realizó estas actividades en la entidad. Quedará registrado quién confirmó y cuándo.</p>
              @if (error()) {
                <app-aviso tipo="bad"><span role="alert">{{ error() }}</span></app-aviso>
              }
              <div class="fila-r">
                <button type="button" class="boton" [disabled]="enviando()" (click)="confirmar(r)">
                  {{ error() ? 'Reintentar confirmación' : 'Confirmar' }}
                </button>
              </div>
            }
            <p><a class="boton-secundario boton--sm" [routerLink]="lista">Volver a reportes por confirmar</a></p>
          </div>
        </app-tarjeta>
      </div>
    } @else {
      <app-te-estado-pantalla [estado]="e" />
      @if (e.tipo === 'error') {
        <p><button type="button" class="boton-secundario boton--sm" (click)="cargar()">Reintentar</button></p>
      }
      @if (e.tipo !== 'cargando') {
        <p><a class="boton-secundario boton--sm" [routerLink]="lista">Volver a reportes por confirmar</a></p>
      }
    }
  `,
  styleUrl: './pantalla.css',
})
export class ConfirmarReporteReal {
  private readonly api = inject(TutorEntidadHttp);
  private readonly router = inject(Router);
  private readonly id = idDeParam(inject(ActivatedRoute).snapshot.queryParamMap.get('r'));

  protected readonly lista = RUTA_POR_CONFIRMAR;
  protected readonly estado = signal<EstadoUi<ReporteEntidad>>(cargando());
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  protected readonly info = signal('');
  protected readonly insignia = insigniaReporte;
  protected readonly fecha = (f: string) => (f ? formatoFecha(f.slice(0, 10)) : '—');

  constructor() {
    this.cargar();
  }

  protected cargar(): void {
    if (this.id === null) {
      this.estado.set(estadoDeError(new ApiError(400, 'validacion', 'Falta el reporte a confirmar.')));
      return;
    }
    this.estado.set(cargando());
    this.api.reporte(this.id).subscribe({
      next: (r) => this.estado.set(exito(r)),
      error: (e: unknown) => this.estado.set(estadoDeError(e)),
    });
  }

  /** Versión más nueva primero. */
  protected ordenadas(r: ReporteEntidad): EvidenciaEntidad[] {
    return [...r.evidencias].sort((a, b) => b.version - a.version || b.id - a.id);
  }

  /** Confirma el reporte MOSTRADO (no el valor crudo de la URL). `enviando` se marca de forma síncrona: un doble clic envía un solo POST. */
  protected confirmar(r: ReporteEntidad): void {
    if (this.enviando()) return;
    this.enviando.set(true);
    this.error.set('');
    this.api.confirmar(r.id).subscribe({
      next: () => {
        const aviso: AvisoConfirmacion = { titulo: 'Reporte confirmado.', texto: `Quedó registrada su confirmación de la semana ${r.semana}.` };
        void this.router.navigate([RUTA_POR_CONFIRMAR], { state: { avisoConfirmacion: aviso } });
      },
      error: (e: unknown) => {
        const err = aApiError(e);
        this.enviando.set(false);
        if (err.status === 409 && err.code === 'confirmacion_duplicada') {
          // Ya estaba confirmado (otra pestaña/sesión): no es un fallo; se vuelve a leer y se muestra confirmado.
          this.info.set('Este reporte ya estaba confirmado.');
          this.cargar();
        } else {
          this.error.set(mensajeDeError(err));
        }
      },
    });
  }
}
