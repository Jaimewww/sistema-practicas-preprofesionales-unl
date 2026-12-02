import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, map, of, switchMap } from 'rxjs';
import type { Observable } from 'rxjs';
import { formatoFecha } from '../../core/demo';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito, vacio } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Aviso, Insignia, Tarjeta } from '../../shared/ui';
import { idDeParam, insigniaReporte, RUTA_POR_CONFIRMAR, type AvisoConfirmacion } from './real.util';
import { TutorEntidadHttp, type ReporteEntidad } from './tutor-entidad.http';
import { EstadoPantalla } from './ui/estado-pantalla';

export type ReportePorConfirmar = ReporteEntidad & { practica_id: number };

/** R2 real · reportes sin confirmación de la entidad, compuestos en el cliente (el API no tiene ese listado). */
@Component({
  selector: 'app-reportes-por-confirmar-real',
  imports: [RouterLink, Tarjeta, Insignia, Aviso, EstadoPantalla],
  template: `
    @let e = estado();
    <div class="grilla">
      @if (aviso(); as a) {
        <app-aviso class="span-12" tipo="ok"><strong>{{ a.titulo }}</strong> {{ a.texto }}</app-aviso>
      }
      <app-tarjeta [titulo]="practica ? 'Reportes por confirmar de la práctica n.º ' + practica : 'Reportes por confirmar'" [span]="12">
        @if (practica) {
          <p class="sub"><a class="vinculo" [routerLink]="lista">Ver todas las prácticas</a></p>
        }
        @if (e.tipo === 'exito') {
          <div class="tabla-caja">
            <table class="tbl" id="tabla-confirmar">
              <caption class="sr-only">Reportes semanales de sus prácticas que aún no confirma</caption>
              <thead>
                <tr>
                  <th scope="col">Práctica</th>
                  <th scope="col">Semana</th>
                  <th scope="col">Horas</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Fecha de registro</th>
                  <th scope="col"><span class="sr-only">Acción</span></th>
                </tr>
              </thead>
              <tbody>
                @for (r of e.datos; track r.id) {
                  <tr>
                    <td><strong>Práctica n.º {{ r.practica_id }}</strong></td>
                    <td>Semana {{ r.semana }}</td>
                    <td>{{ r.horas_reportadas }} h</td>
                    <td><app-insignia [tipo]="insignia(r.estado).tipo" [texto]="insignia(r.estado).texto" /></td>
                    <td>{{ fecha(r.fecha_registro) }}</td>
                    <td>
                      <a class="vinculo" routerLink="/tutor-entidad/confirmar-reporte" [queryParams]="{ r: r.id, p: r.practica_id }">Revisar y confirmar<span class="sr-only"> la semana {{ r.semana }} de la práctica n.º {{ r.practica_id }}</span></a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (e.tipo === 'error') {
          <app-te-estado-pantalla [estado]="e" />
          <p><button type="button" class="boton-secundario boton--sm" (click)="cargar()">Reintentar</button></p>
        } @else {
          <app-te-estado-pantalla [estado]="e" vacioTitulo="Sin reportes por confirmar" vacioTexto="No tiene reportes por confirmar." />
        }
      </app-tarjeta>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class ReportesPorConfirmarReal {
  private readonly api = inject(TutorEntidadHttp);
  /** Filtro opcional `?p=<práctica>`: con él solo se consulta esa práctica. */
  protected readonly practica = idDeParam(inject(ActivatedRoute).snapshot.queryParamMap.get('p'));
  protected readonly lista = RUTA_POR_CONFIRMAR;
  protected readonly estado = signal<EstadoUi<ReportePorConfirmar[]>>(cargando());
  protected readonly aviso = signal<AvisoConfirmacion | null>(null);
  protected readonly insignia = insigniaReporte;
  protected readonly fecha = (f: string) => (f ? formatoFecha(f.slice(0, 10)) : '—');

  constructor() {
    const state = (inject(Router).getCurrentNavigation()?.extras.state ?? history.state) as { avisoConfirmacion?: AvisoConfirmacion } | null;
    this.aviso.set(state?.avisoConfirmacion ?? null);
    this.cargar();
  }

  protected cargar(): void {
    this.estado.set(cargando());
    this.reportes().subscribe({
      next: (l) => this.estado.set(l.length ? exito(l) : vacio()),
      error: (e: unknown) => this.estado.set(estadoDeError(e)),
    });
  }

  /**
   * Costo N+1: 1 llamada a `/practicas/` y 1 a `/practicas/<id>/reportes/` por práctica (forkJoin), porque el API
   * no ofrece un listado de «por confirmar». Si una falla, falla todo (estado de error con «Reintentar»).
   */
  private reportes(): Observable<ReportePorConfirmar[]> {
    const ids$ = this.practica === null ? this.api.practicas().pipe(map((ps) => ps.map((p) => p.id))) : of([this.practica]);
    return ids$.pipe(
      switchMap((ids) =>
        ids.length === 0
          ? of([])
          : forkJoin(ids.map((id) => this.api.reportesDePractica(id).pipe(map((rs) => rs.map((r) => ({ ...r, practica_id: id }))))))
      ),
      map((grupos) => grupos.flat().filter((r) => r.confirmacion === null)),
    );
  }
}
