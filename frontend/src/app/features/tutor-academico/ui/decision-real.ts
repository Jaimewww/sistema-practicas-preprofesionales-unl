import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiError } from '../../../core/api/envelope';
import { mensajeDeError } from '../../../core/errores';
import { Aviso, Tarjeta } from '../../../shared/ui';
import type { AccionRevision } from '../tutor-academico.http';
import { ERROR_SIN_OBSERVACION } from './decision-revision';

/**
 * Tarjeta «Decisión» de T2 en modo real: la misma regla que la del demo (devolver exige la observación
 * y, sin ella, no se envía nada), pero la decisión la ejecuta la función `ejecutar` (el adaptador HTTP).
 */
@Component({
  selector: 'app-decision-real',
  imports: [Tarjeta, Aviso],
  host: { style: 'display: contents' },
  template: `
    <app-tarjeta titulo="Decisión" [span]="12">
      <div class="cuerpo">
        @if (falloApi()) {
          <app-aviso tipo="bad">{{ falloApi() }}</app-aviso>
        }
        <div class="campo" [class.campo--error]="error()">
          <label for="observacion-real">Observación</label>
          <textarea
            #observacionEl
            id="observacion-real"
            rows="4"
            placeholder="Indique qué debe corregir el estudiante"
            [value]="observacion()"
            [attr.aria-invalid]="error() ? 'true' : null"
            [attr.aria-describedby]="error() ? 'observacion-real-error observacion-real-ayuda' : 'observacion-real-ayuda'"
            (input)="escribir($any($event.target).value)"
          ></textarea>
          @if (error()) {
            <p class="campo__mensaje" id="observacion-real-error" role="alert">{{ errorTexto }}</p>
          }
          <p class="campo__mensaje" id="observacion-real-ayuda">Obligatoria para devolver; para validar es opcional.</p>
        </div>
        @if (error()) {
          <p class="texto">No se registró la decisión: el elemento sigue en su bandeja de pendientes, en revisión.</p>
        }
        <div class="acciones-fila">
          <button type="button" class="boton" [disabled]="enviando() || deshabilitada()" (click)="decidir('validar')">Validar</button>
          <button type="button" class="boton-secundario" [disabled]="enviando() || deshabilitada()" (click)="decidir('devolver')">Devolver</button>
        </div>
      </div>
    </app-tarjeta>
  `,
  styleUrl: '../pantalla.css',
  styles: `
    textarea {
      width: 100%;
      min-height: 110px;
      padding: var(--espacio-3) 14px;
      font: inherit;
      color: var(--color-texto);
      resize: vertical;
      background: #fff;
      border: 1px solid #7b838c;
      border-radius: 10px;
    }
    textarea:focus {
      outline: none;
      border-color: var(--color-enlace);
      box-shadow: 0 0 0 3px rgba(0, 80, 158, 0.18);
    }
    .campo {
      display: grid;
      gap: 6px;
    }
    .campo label {
      font-weight: 600;
      color: var(--color-marino);
    }
    .campo__mensaje {
      margin: 0;
      font-size: 13px;
      color: var(--color-texto-suave);
    }
    .campo--error label,
    .campo--error [role='alert'] {
      font-weight: 600;
      color: var(--color-error);
    }
    .campo--error textarea {
      background: #fff8f8;
      border-color: var(--color-error);
    }
  `,
})
export class DecisionReal {
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('observacionEl');

  readonly ejecutar = input.required<(accion: AccionRevision, observacion: string) => Observable<unknown>>();
  /** Bloquea la decisión (p. ej. el pendiente ya no corresponde al informe mostrado). */
  readonly deshabilitada = input(false);
  /** Se emite con la acción ya registrada por el API. */
  readonly decidida = output<AccionRevision>();

  protected readonly errorTexto = ERROR_SIN_OBSERVACION;
  protected readonly observacion = signal('');
  protected readonly error = signal(false);
  protected readonly falloApi = signal('');
  protected readonly enviando = signal(false);

  protected escribir(texto: string): void {
    this.observacion.set(texto);
    if (texto.trim()) this.error.set(false);
  }

  protected decidir(accion: AccionRevision): void {
    if (this.deshabilitada()) return;
    this.falloApi.set('');
    if (accion === 'devolver' && !this.observacion().trim()) {
      this.error.set(true);
      this.campo()?.nativeElement.focus();
      return;
    }
    this.error.set(false);
    this.enviando.set(true);
    this.ejecutar()(accion, this.observacion().trim()).subscribe({
      next: () => {
        this.enviando.set(false);
        this.decidida.emit(accion);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        if (e instanceof ApiError && e.campos['observacion']) this.error.set(true);
        else this.falloApi.set(e instanceof ApiError ? mensajeDeError(e) || 'No se pudo registrar la decisión.' : 'No se pudo registrar la decisión.');
      },
    });
  }
}
