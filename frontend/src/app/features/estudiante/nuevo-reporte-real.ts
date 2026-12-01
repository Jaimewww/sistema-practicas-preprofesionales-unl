import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { distinctUntilChanged, map, Subscription } from 'rxjs';
import { aApiError } from '../../core/api/api-error.interceptor';
import { Aviso, Tarjeta } from '../../shared/ui';
import type { Reporte } from '../reportes/reporte.model';
import { mensajeDeEnvio } from './reporte-semanal-real';
import { errorDeEvidencias, ReportesEstudianteHttp } from './reportes-estudiante.http';

/** `?p=` como id positivo; `null` cuando falta: en modo real no se inventa la práctica 1 del demo. */
function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}

type Campo = 'semana' | 'horas_reportadas' | 'actividades' | 'evidencias';
const CAMPOS: Campo[] = ['semana', 'horas_reportadas', 'actividades', 'evidencias'];

const entero = (valor: string): number | null => (/^\d+$/.test(valor.trim()) && Number(valor) > 0 ? Number(valor) : null);

/**
 * E4 real · nuevo reporte semanal (C-03): semana, horas, actividades y PDF de evidencia por
 * `POST /practicas/{id}/reportes/` en multipart. Valida antes los mismos límites que el
 * backend (actividades, al menos un PDF, extensión `.pdf`, 5 MB) y pinta sus errores por campo.
 */
@Component({
  selector: 'app-nuevo-reporte-real',
  imports: [RouterLink, Tarjeta, Aviso],
  template: `
    @if (practicaId() === null) {
      <app-tarjeta titulo="Nuevo reporte semanal">
        <div class="cuerpo">
          <p class="texto">Elegí una práctica para registrar su reporte semanal.</p>
          <a class="boton" routerLink="/estudiante/plan">Elegir la práctica</a>
        </div>
      </app-tarjeta>
    } @else if (creado(); as r) {
      <app-aviso tipo="ok">
        <p class="titulo-aviso"><strong>Reporte de la semana {{ r.semana }} enviado.</strong> Quedó «en revisión» de su tutor académico.</p>
        <a class="enlace" routerLink="/estudiante/reporte" [queryParams]="{ p: practicaId(), r: r.id }">Ver el reporte</a>
      </app-aviso>
    } @else {
      <app-tarjeta titulo="Nuevo reporte semanal" sub="Registre las horas de la semana, sus actividades y la evidencia en PDF.">
        <form #formulario class="cuerpo" (submit)="$event.preventDefault(); enviar()" novalidate>
          <div class="campo" [class.campo--error]="errores()['semana']">
            <label for="semana">Semana <span class="req" aria-hidden="true">*</span></label>
            <input id="semana" type="number" min="1" (input)="semana.set($any($event.target).value)" />
            @if (errores()['semana']; as m) { <p class="campo__mensaje" id="error-semana" role="alert">{{ m }}</p> }
          </div>
          <div class="campo" [class.campo--error]="errores()['horas_reportadas']">
            <label for="horas">Horas reportadas <span class="req" aria-hidden="true">*</span></label>
            <input id="horas" type="number" min="1" (input)="horas.set($any($event.target).value)" />
            @if (errores()['horas_reportadas']; as m) { <p class="campo__mensaje" id="error-horas_reportadas" role="alert">{{ m }}</p> }
          </div>
          <div class="campo" [class.campo--error]="errores()['actividades']">
            <label for="actividades">Actividades realizadas <span class="req" aria-hidden="true">*</span></label>
            <textarea id="actividades" (input)="actividades.set($any($event.target).value)"></textarea>
            @if (errores()['actividades']; as m) { <p class="campo__mensaje" id="error-actividades" role="alert">{{ m }}</p> }
          </div>
          <div class="campo" [class.campo--error]="errores()['evidencias']">
            <label for="evidencias">Evidencias en PDF <span class="req" aria-hidden="true">*</span></label>
            <input id="evidencias" type="file" multiple accept="application/pdf,.pdf" (change)="evidencias.set(lista($any($event.target).files))" />
            <span class="ayuda">Al menos un PDF; cada uno hasta 5 MB.</span>
            @if (errores()['evidencias']; as m) { <p class="campo__mensaje" id="error-evidencias" role="alert">{{ m }}</p> }
          </div>
          @if (errorEnvio()) {
            <app-aviso tipo="bad"><span role="alert">{{ errorEnvio() }}</span></app-aviso>
          }
          <div class="acciones-fila">
            <button class="boton" type="submit" [disabled]="enviando()">{{ enviando() ? 'Enviando…' : 'Enviar a revisión' }}</button>
          </div>
        </form>
      </app-tarjeta>
    }
  `,
  styleUrls: ['./pantalla.css', './informe-final.css'],
})
export class NuevoReporteReal {
  private readonly api = inject(ReportesEstudianteHttp);
  private readonly formulario = viewChild<ElementRef<HTMLFormElement>>('formulario');
  private envio = new Subscription();
  protected readonly practicaId = signal<number | null>(null);

  protected readonly semana = signal('');
  protected readonly horas = signal('');
  protected readonly actividades = signal('');
  protected readonly evidencias = signal<File[]>([]);
  protected readonly errores = signal<Partial<Record<Campo, string>>>({});
  protected readonly errorEnvio = signal('');
  protected readonly enviando = signal(false);
  protected readonly creado = signal<Reporte | null>(null);

  constructor() {
    // `?p=` puede cambiar sin recrear el componente: nada del formulario ni del envío anterior se reutiliza.
    inject(ActivatedRoute)
      .queryParamMap.pipe(
        map((q) => idDeParam(q.get('p'))),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        this.envio.unsubscribe();
        this.formulario()?.nativeElement.reset();
        this.semana.set('');
        this.horas.set('');
        this.actividades.set('');
        this.evidencias.set([]);
        this.errores.set({});
        this.errorEnvio.set('');
        this.enviando.set(false);
        this.creado.set(null);
        this.practicaId.set(id);
      });
  }

  protected lista(archivos: FileList | File[] | null): File[] {
    return Array.from(archivos ?? []);
  }

  protected enviar(): void {
    const id = this.practicaId();
    const semana = entero(this.semana());
    const horas = entero(this.horas());
    const actividades = this.actividades().trim();
    const evidencias = this.evidencias();
    const errores: Partial<Record<Campo, string>> = {};
    if (semana === null) errores.semana = 'Indique la semana con un número entero mayor que 0.';
    if (horas === null) errores.horas_reportadas = 'Indique las horas con un número entero mayor que 0.';
    if (actividades === '') errores.actividades = 'Describa las actividades realizadas en la semana.';
    const errorArchivos = errorDeEvidencias(evidencias, true);
    if (errorArchivos !== null) errores.evidencias = errorArchivos;
    this.errores.set(errores);
    this.errorEnvio.set('');
    if (id === null || semana === null || horas === null || Object.keys(errores).length > 0 || this.enviando()) return;
    this.enviando.set(true);
    this.envio = this.api.crear(id, { semana, horas_reportadas: horas, actividades, evidencias }).subscribe({
      next: (reporte) => {
        this.enviando.set(false);
        this.creado.set(reporte);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        const error = aApiError(e);
        const porCampo: Partial<Record<Campo, string>> = {};
        for (const campo of CAMPOS) if (error.campos[campo]?.length) porCampo[campo] = error.campos[campo].join(' ');
        this.errores.set(porCampo);
        if (Object.keys(porCampo).length === 0) this.errorEnvio.set(mensajeDeEnvio(error));
      },
    });
  }
}
