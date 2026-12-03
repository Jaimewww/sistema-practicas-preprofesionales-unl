import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito, vacio } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Aviso, Insignia, Tarjeta } from '../../shared/ui';
import { insigniaEstado, RUTA_EVALUACION, type AvisoRevision } from './real.util';
import { TutorAcademicoHttp, type PendienteReal } from './tutor-academico.http';
import { EstadoPantalla } from './ui/estado-pantalla';

/** T1 real · cola de pendientes del API: solo práctica, semana/horas o versión y estado (sin inventar el resto). */
@Component({
  selector: 'app-pendientes-real',
  imports: [RouterLink, Tarjeta, Insignia, Aviso, EstadoPantalla],
  template: `
    @let e = estado();
    <div class="grilla">
      @if (aviso(); as a) {
        <app-aviso class="span-12" tipo="ok"><strong>{{ a.titulo }}</strong> {{ a.texto }}</app-aviso>
      }
      <app-tarjeta titulo="Reportes e informes por revisar" [span]="12">
        <div class="acciones-fila" style="margin-bottom: var(--espacio-3);">
          <a class="boton-secundario boton-sm" [routerLink]="evaluacion">Evaluación final</a>
        </div>
        @if (e.tipo === 'exito') {
          <div class="tabla">
            <table class="tbl" id="tabla-pendientes">
              <caption class="sr-only">Reportes semanales e informes finales de sus tutorados que esperan su revisión</caption>
              <thead>
                <tr>
                  <th scope="col">Tipo</th>
                  <th scope="col">Práctica</th>
                  <th scope="col">Detalle</th>
                  <th scope="col">Estado</th>
                  <th scope="col"><span class="sr-only">Acción</span></th>
                </tr>
              </thead>
              <tbody>
                @for (p of e.datos; track p.tipo + p.id) {
                  <tr>
                    <td><app-insignia tipo="info" [texto]="p.tipo === 'reporte' ? 'Reporte semanal' : 'Informe final'" /></td>
                    <td>Práctica n.º {{ p.practica_id }}</td>
                    <td>{{ detalle(p) }}</td>
                    <td><app-insignia [tipo]="estadoDe(p).tipo" [texto]="estadoDe(p).texto" /></td>
                    <td>
                      <a class="vinculo" [routerLink]="ruta(p)" [queryParams]="params(p)">Revisar<span class="sr-only"> {{ p.tipo === 'reporte' ? 'reporte semanal' : 'informe final' }} de la práctica n.º {{ p.practica_id }}</span></a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (e.tipo === 'error') {
          <app-aviso tipo="bad">{{ e.mensaje }}</app-aviso>
          <p><button type="button" class="boton-secundario boton-sm" (click)="cargar()">Reintentar</button></p>
        } @else {
          <app-estado-pantalla [estado]="e" vacioTitulo="Sin pendientes de revisión" vacioTexto="No tiene reportes ni informes por revisar. Los nuevos envíos de sus tutorados aparecerán aquí." />
        }
      </app-tarjeta>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class PendientesReal {
  private readonly api = inject(TutorAcademicoHttp);
  protected readonly estado = signal<EstadoUi<PendienteReal[]>>(cargando());
  protected readonly aviso = signal<AvisoRevision | null>(null);
  protected readonly evaluacion = RUTA_EVALUACION;
  protected readonly estadoDe = (p: PendienteReal) => insigniaEstado(p.estado);

  constructor() {
    const state = (inject(Router).getCurrentNavigation()?.extras.state ?? history.state) as { avisoRevision?: AvisoRevision } | null;
    this.aviso.set(state?.avisoRevision ?? null);
    this.cargar();
  }

  protected cargar(): void {
    this.estado.set(cargando());
    this.api.pendientes().subscribe({
      next: (lista) => this.estado.set(lista.length ? exito(lista) : vacio()),
      error: (e: unknown) => this.estado.set(estadoDeError(e)),
    });
  }

  protected detalle(p: PendienteReal): string {
    return p.tipo === 'reporte' ? `Semana ${p.semana} · ${p.horas_reportadas} h` : `Versión ${p.version}`;
  }

  protected ruta(p: PendienteReal): string {
    return p.tipo === 'reporte' ? '/tutor-academico/revisar/reporte' : '/tutor-academico/revisar/informe';
  }

  protected params(p: PendienteReal): Record<string, string | number> {
    return p.tipo === 'reporte' ? { r: p.id } : { r: p.clave, p: p.practica_id };
  }
}
