import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../shared/ui';
import { RUTA_PRACTICANTES } from './real.util';

/** Pantalla del tutor de la entidad sin API real en este corte: no toca el mock ni inventa datos. */
@Component({
  selector: 'app-te-no-disponible',
  imports: [RouterLink, Aviso],
  template: `
    <div class="grilla">
      <app-aviso class="span-12" tipo="info">Esta pantalla todavía no está disponible con datos reales en este corte.</app-aviso>
      <p class="span-12"><a class="boton-secundario boton--sm" [routerLink]="practicantes">Mis practicantes</a></p>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class NoDisponible {
  protected readonly practicantes = RUTA_PRACTICANTES;
}
