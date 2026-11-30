import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterOutlet } from '@angular/router';
import { distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { inicial } from '../../core/estado-ui';
import { Aviso, Insignia, Pestanas, Tarjeta, type PestanaItem } from '../../shared/ui';
import type { Practica } from '../practicas/practica.model';
import { aEstado } from './estudiante.util';
import { MisPracticasReal } from './mis-practicas-real';
import { PracticaEstudianteHttp } from './practica-estudiante.http';
import { idDeParam, insigniaEstadoReal, textoEstadoReal, textoTipoReal } from './practica-real.util';
import { EstadoPantalla } from './ui/estado-pantalla';

/**
 * Marco real de «Mi práctica»: cabecera parcial con `GET /practicas/{id}/` (tipo, estado y horas
 * requeridas; entidad, periodo, tutores y carrera llegan con la ficha ampliada) y las pestañas,
 * que siempre llevan `?p=<id>` para que la activa coincida con la URL.
 *
 * Sin `?p=` no se supone la práctica 1 del demo: se listan las visibles para elegir, como en el
 * plan de actividades real.
 */
@Component({
  selector: 'app-practica-layout-real',
  imports: [RouterOutlet, Tarjeta, Insignia, Pestanas, Aviso, EstadoPantalla, MisPracticasReal],
  template: `
    <div class="grilla">
      @if (id() === null) {
        <app-aviso class="span-12" tipo="info">Elija la práctica que quiere abrir.</app-aviso>
        <app-mis-practicas-real class="span-12" />
      } @else {
        @let e = estado();
        @if (e.tipo === 'exito') {
          @let p = e.datos;
          <app-tarjeta titulo="Datos de la práctica" [span]="12">
            <div class="cuerpo cabecera-datos">
              <dl class="datos datos--tres">
                <div><dt>Tipo</dt><dd>{{ textoTipo(p) }}</dd></div>
                <div><dt>Estado</dt><dd><app-insignia [tipo]="insignia(p.estado)" [texto]="textoEstado(p.estado)" /></dd></div>
                <div><dt>Horas requeridas</dt><dd>{{ p.horas_requeridas }} h</dd></div>
              </dl>
            </div>
          </app-tarjeta>
        } @else {
          <app-estado-pantalla class="span-12" [estado]="e" />
        }
        <div class="span-12">
          <app-pestanas etiqueta="Secciones de la práctica" [items]="pestanas()" />
        </div>
        <router-outlet />
      }
    </div>
  `,
  styleUrl: './pantalla.css',
  // Las pestañas ya traen su propio margen inferior: se descuenta el de la rejilla para que no se sume.
  styles: `
    app-pestanas {
      margin-bottom: calc(var(--espacio-4) * -1);
    }
  `,
})
export class PracticaLayoutReal {
  private readonly api = inject(PracticaEstudianteHttp);
  private readonly ruta = inject(ActivatedRoute);

  /** Práctica de `?p=`; `null` mientras no haya una. */
  protected readonly id = toSignal(this.ruta.queryParamMap.pipe(map((q) => idDeParam(q.get('p')))), {
    initialValue: idDeParam(this.ruta.snapshot.queryParamMap.get('p')),
  });

  protected readonly estado = toSignal(
    this.ruta.queryParamMap.pipe(
      map((q) => idDeParam(q.get('p'))),
      distinctUntilChanged(),
      switchMap((id) => (id === null ? of(inicial<Practica>()) : aEstado(this.api.practica(id)))),
    ),
    { initialValue: inicial<Practica>() },
  );

  protected readonly textoTipo = textoTipoReal;
  protected readonly textoEstado = textoEstadoReal;
  protected readonly insignia = insigniaEstadoReal;

  protected readonly pestanas = computed<PestanaItem[]>(() => {
    const parametros = { p: this.id() };
    return [
      { texto: 'Resumen', enlace: '/estudiante/practica', parametros },
      { texto: 'Plan', enlace: '/estudiante/practica/plan', parametros },
      { texto: 'Reportes semanales', enlace: '/estudiante/practica/reportes', parametros },
      { texto: 'Informe final', enlace: '/estudiante/informe-final', parametros },
    ];
  });
}
