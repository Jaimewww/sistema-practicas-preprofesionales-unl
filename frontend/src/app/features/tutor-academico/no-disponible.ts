import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../shared/ui';
import { RUTA_PENDIENTES } from './real.util';

/** Pantalla del tutor académico sin API real en este corte: no toca el mock ni inventa datos. */
@Component({
  selector: 'app-no-disponible',
  imports: [RouterLink, Aviso],
  template: `
    <div class="grilla">
      <app-aviso class="span-12" tipo="info">Esta pantalla todavía no está disponible con datos reales en este corte.</app-aviso>
      <p class="span-12"><a class="boton-secundario boton-sm" [routerLink]="pendientes">Pendientes de revisión</a></p>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class NoDisponible {
  protected readonly pendientes = RUTA_PENDIENTES;
}
