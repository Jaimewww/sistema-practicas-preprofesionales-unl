import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../shared/ui';

/**
 * Tablero y resumen del estudiante en modo real: necesitan la ficha ampliada de la práctica
 * (`?vista=estudiante`), que el backend todavía no expone. No toca el mock ni inventa datos.
 */
@Component({
  selector: 'app-no-disponible-estudiante',
  imports: [RouterLink, Aviso],
  host: { class: 'span-12' },
  template: `
    <div class="grilla">
      <app-aviso class="span-12" tipo="info">
        Esta pantalla todavía no está disponible con datos reales: sus datos llegan con la ficha ampliada de la práctica.
        Mientras tanto puede abrir su práctica desde «Mis prácticas».
      </app-aviso>
      <p class="span-12"><a class="boton-secundario boton-sm" routerLink="/estudiante/mis-practicas">Mis prácticas</a></p>
    </div>
  `,
  styleUrl: './pantalla.css',
})
export class NoDisponibleEstudiante {}
