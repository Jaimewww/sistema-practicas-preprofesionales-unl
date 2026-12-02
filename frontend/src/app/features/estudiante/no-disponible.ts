import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../shared/ui';

/**
 * Tablero del estudiante en modo real: se arma con la semana actual y el rezago frente a lo
 * esperado, que el API no ofrece (ni la ficha de `?vista=estudiante`). No toca el mock ni inventa datos.
 */
@Component({
  selector: 'app-no-disponible-estudiante',
  imports: [RouterLink, Aviso],
  host: { class: 'span-12' },
  template: `
    <div class="grilla">
      <app-aviso class="span-12" tipo="info">
        Esta pantalla todavía no está disponible con datos reales: la semana actual y el rezago de la práctica aún no los ofrece el API.
        Mientras tanto puede abrir su práctica desde «Mis prácticas».
      </app-aviso>
      <p class="span-12"><a class="boton-secundario boton-sm" routerLink="/estudiante/mis-practicas">Mis prácticas</a></p>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class NoDisponibleEstudiante {}
