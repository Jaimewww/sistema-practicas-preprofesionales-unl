import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, RouterOutlet } from '@angular/router';
import { distinctUntilChanged, map } from 'rxjs';
import { SelectorPractica } from '../practicas/selector-practica/selector-practica';
import { Pestanas, type PestanaItem } from '../../shared/ui';

/** `?p=` como ID positivo; `null` cuando falta o es inválido. */
function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * Marco real del detalle de Dirección: sin ID por defecto, con selector de
 * práctica cuando falta `?p=` y pestañas solo con el ID real.
 */
@Component({
  selector: 'app-cierre-layout-real',
  imports: [RouterOutlet, RouterLink, Pestanas, SelectorPractica],
  template: `
    @if (id() === null) {
      <app-selector-practica (seleccion)="elegir($event)" />
    } @else {
      <app-pestanas etiqueta="Secciones" [items]="pestanas()" />
      <router-outlet />
      <div class="acciones-fila">
        <a class="boton-secundario" routerLink="/director/cierres">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          Volver a los cierres
        </a>
      </div>
    }
  `,
  styleUrl: './pantalla.css',
})
export class CierreLayoutReal {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly id = toSignal(
    this.ruta.queryParamMap.pipe(map((q) => idDeParam(q.get('p'))), distinctUntilChanged()),
    { initialValue: idDeParam(this.ruta.snapshot.queryParamMap.get('p')) },
  );

  protected readonly pestanas = computed<PestanaItem[]>(() => {
    const id = this.id();
    if (id === null) return [];
    const parametros = { p: id };
    return [
      { texto: 'Resumen del cierre', enlace: '/director/cierre', parametros },
      { texto: 'Historial', enlace: '/director/cierre/historial', parametros },
    ];
  });

  protected elegir(id: number): void {
    this.router.navigate([], {
      queryParams: { p: id },
      queryParamsHandling: 'merge',
    });
  }
}
