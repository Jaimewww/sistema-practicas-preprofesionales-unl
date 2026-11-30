import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { cargando } from '../../core/estado-ui';
import { Insignia, Tarjeta } from '../../shared/ui';
import type { Practica } from '../practicas/practica.model';
import { PracticasApi } from '../practicas/practicas.api';
import { aEstado } from './estudiante.util';
import { insigniaEstadoReal, textoEstadoReal, textoTipoReal } from './practica-real.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/**
 * E1 real · Mis prácticas desde `GET /practicas/`. La tarjeta del API solo trae tipo, subtipo,
 * estado y horas requeridas: entidad, periodo, tutores y avance llegan con la ficha ampliada.
 * Cada práctica lleva a «Mi práctica» con `?p=<id>`.
 */
@Component({
  selector: 'app-mis-practicas-real',
  imports: [RouterLink, Tarjeta, Insignia, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      <div class="grilla">
        @for (p of e.datos; track p.id) {
          <app-tarjeta [titulo]="textoTipo(p)" [span]="6">
            <div class="cuerpo">
              <div class="insignias">
                <app-insignia [tipo]="insignia(p.estado)" [texto]="textoEstado(p.estado)" />
              </div>
              <p class="texto">{{ p.horas_requeridas }} h requeridas</p>
              <div class="acciones-fila">
                <a class="boton" routerLink="/estudiante/practica" [queryParams]="{ p: p.id }">Ir a mi práctica</a>
              </div>
            </div>
          </app-tarjeta>
        }
      </div>
    } @else {
      <app-estado-pantalla [estado]="e" vacioTitulo="Aún no tiene prácticas" vacioTexto="Cuando la coordinación le asigne una práctica la verá aquí." />
    }
  `,
  styleUrl: './pantalla.css',
})
export class MisPracticasReal {
  private readonly api = inject(PracticasApi);
  protected readonly estado = toSignal(aEstado(this.api.listar(), (lista) => lista.length === 0), {
    initialValue: cargando<Practica[]>(),
  });

  protected readonly textoTipo = textoTipoReal;
  protected readonly textoEstado = textoEstadoReal;
  protected readonly insignia = insigniaEstadoReal;
}
