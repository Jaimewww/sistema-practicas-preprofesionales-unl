import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito, vacio } from '../../core/estado-ui';
import { estadoDeError } from '../../core/errores';
import { Insignia, Tarjeta } from '../../shared/ui';
import { etiquetaTipoPractica, insigniaPractica, RUTA_POR_CONFIRMAR } from './real.util';
import { TutorEntidadHttp, type PracticaEntidad } from './tutor-entidad.http';
import { EstadoPantalla } from './ui/estado-pantalla';

/** R1 real · prácticas laborales del tutor según `/practicas/`: el API no entrega nombres, solo el id de la práctica. */
@Component({
  selector: 'app-practicantes-real',
  imports: [RouterLink, Tarjeta, Insignia, EstadoPantalla],
  template: `
    @let e = estado();
    <div class="grilla">
      <app-tarjeta titulo="Prácticas laborales a su cargo" [span]="12">
        @if (e.tipo === 'exito') {
          <div class="tabla-caja">
            <table class="tbl" id="tabla-practicantes">
              <caption class="sr-only">Sus prácticas laborales, con tipo, estado y horas requeridas</caption>
              <thead>
                <tr>
                  <th scope="col">Práctica</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Horas requeridas</th>
                  <th scope="col"><span class="sr-only">Acción</span></th>
                </tr>
              </thead>
              <tbody>
                @for (p of e.datos; track p.id) {
                  <tr>
                    <td><strong>Práctica n.º {{ p.id }}</strong></td>
                    <td>{{ tipoDe(p) }}</td>
                    <td><app-insignia [tipo]="estadoDe(p).tipo" [texto]="estadoDe(p).texto" /></td>
                    <td>{{ p.horas_requeridas }} h</td>
                    <td>
                      <a class="vinculo" [routerLink]="reportes" [queryParams]="{ p: p.id }">Reportes por confirmar<span class="sr-only"> de la práctica n.º {{ p.id }}</span></a>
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
          <app-te-estado-pantalla [estado]="e" vacioTitulo="Sin practicantes asignados" vacioTexto="Todavía no tiene practicantes asignados." />
        }
      </app-tarjeta>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class PracticantesReal {
  private readonly api = inject(TutorEntidadHttp);
  protected readonly reportes = RUTA_POR_CONFIRMAR;
  protected readonly estado = signal<EstadoUi<PracticaEntidad[]>>(cargando());
  protected readonly tipoDe = (p: PracticaEntidad) => etiquetaTipoPractica(p.tipo, p.subtipo);
  protected readonly estadoDe = (p: PracticaEntidad) => insigniaPractica(p.estado);

  constructor() {
    this.cargar();
  }

  protected cargar(): void {
    this.estado.set(cargando());
    this.api.practicas().subscribe({
      next: (l) => this.estado.set(l.length ? exito(l) : vacio()),
      error: (e: unknown) => this.estado.set(estadoDeError(e)),
    });
  }
}
