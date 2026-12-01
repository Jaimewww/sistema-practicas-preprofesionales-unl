import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/envelope';
import { formatoFecha } from '../../core/demo';
import { estadoDeError, mensajeDeError } from '../../core/errores';
import type { EstadoUi } from '../../core/estado-ui';
import { cargando, exito, vacio } from '../../core/estado-ui';
import { Aviso, Contador, Insignia, Tarjeta, type TipoInsignia } from '../../shared/ui';
import { idDeParam, insigniaEstado, RUTA_PENDIENTES } from './real.util';
import {
  TutorAcademicoHttp,
  type EvaluacionFinalReal as EvaluacionFinalDto,
  type InformeDetalle,
  type PracticaResumenReal,
} from './tutor-academico.http';
import { EstadoPantalla } from './ui/estado-pantalla';
import { MINIMO_APROBACION } from './ui/formulario-evaluacion';

const RUTA_EVALUACION = '/tutor-academico/evaluacion';

const ESTADO_PRACTICA: Record<string, { tipo: TipoInsignia; texto: string }> = {
  asignada: { tipo: 'info', texto: 'Asignada' },
  en_curso: { tipo: 'info', texto: 'En curso' },
  en_revision_final: { tipo: 'warn', texto: 'En revisión final' },
  suspendida: { tipo: 'bad', texto: 'Suspendida' },
  cancelada: { tipo: 'bad', texto: 'Cancelada' },
  cerrada: { tipo: 'ok', texto: 'Cerrada' },
};

type VistaReal =
  | { modo: 'lista'; practicas: PracticaResumenReal[] }
  | { modo: 'detalle'; practica: PracticaResumenReal; informe: InformeDetalle | null };

/**
 * T5 real · Evaluación final (RF-17, HU-11, C-11) contra `POST /api/v1/practicas/{id}/evaluacion/`.
 * Solo habla con la API real: no cae al mock ni inventa informes o evaluaciones.
 * Sin `?p=` lista las prácticas visibles del tutor (`GET /practicas/`); con `?p=<id>` carga la
 * práctica y el estado real del informe final del estudiante, y permite registrar el porcentaje.
 */
@Component({
  selector: 'app-evaluacion-final-real',
  imports: [ReactiveFormsModule, RouterLink, Aviso, Contador, Insignia, Tarjeta, EstadoPantalla],
  template: `
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let vista = e.datos;
      @if (vista.modo === 'lista') {
        <div class="grilla">
          <app-tarjeta titulo="Selecciona una práctica para evaluar" [span]="12">
            <p class="texto">
              Elige la práctica en revisión final sobre la que registrarás la evaluación de desempeño (RF-17, Art. 339).
            </p>
            <div class="tabla">
              <table class="tbl" id="tabla-evaluacion-practicas">
                <caption class="sr-only">Prácticas asignadas al tutor académico disponibles para evaluar</caption>
                <thead>
                  <tr>
                    <th scope="col">Práctica</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Horas requeridas</th>
                    <th scope="col">Estado</th>
                    <th scope="col"><span class="sr-only">Acción</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of vista.practicas; track p.id) {
                    <tr>
                      <td>Práctica n.º {{ p.id }}</td>
                      <td>{{ tipoPractica(p.tipo) }}</td>
                      <td>{{ p.horas_requeridas }} h</td>
                      <td><app-insignia [tipo]="estadoPractica(p.estado).tipo" [texto]="estadoPractica(p.estado).texto" /></td>
                      <td>
                        <a class="vinculo" [routerLink]="rutaEvaluacion" [queryParams]="{ p: p.id }">Evaluar</a>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </app-tarjeta>
        </div>
      } @else {
        @let p = vista.practica;
        @let inf = vista.informe;
        <div class="grilla">
          <app-tarjeta [titulo]="'Evaluación final · Práctica n.º ' + p.id" [span]="8">
            <div class="cuerpo">
              <dl class="dl">
                <dt>Tipo</dt>
                <dd>{{ tipoPractica(p.tipo) }}</dd>
                <dt>Estado de la práctica</dt>
                <dd><app-insignia [tipo]="estadoPractica(p.estado).tipo" [texto]="estadoPractica(p.estado).texto" /></dd>
                <dt>Horas requeridas</dt>
                <dd>{{ p.horas_requeridas }} h</dd>
                <dt>Informe final del estudiante</dt>
                <dd>
                  @if (inf) {
                    <app-insignia [tipo]="insigniaInforme(inf.estado).tipo" [texto]="insigniaInforme(inf.estado).texto" />
                    <span> (versión {{ inf.version }})</span>
                  } @else {
                    <app-insignia tipo="warn" texto="Sin presentar" />
                  }
                </dd>
              </dl>

              @if (p.estado !== 'en_revision_final') {
                <app-aviso tipo="warn">
                  La práctica está «{{ estadoPractica(p.estado).texto }}»: el servidor solo admite la evaluación final cuando la práctica está «En revisión final».
                </app-aviso>
              }

              @if (errores().length) {
                <div class="resumen-error" role="alert">
                  <p>No se pudo registrar la evaluación. Revisa lo siguiente:</p>
                  <ul>
                    @for (m of errores(); track m) {
                      <li>{{ m }}</li>
                    }
                  </ul>
                </div>
              }

              @if (registrada(); as r) {
                <app-aviso tipo="info">
                  <strong>Evaluación final registrada</strong> el {{ fecha(r.fecha) }}. Desempeño {{ r.porcentaje }} %:
                  {{ r.resultado === 'aprobada' ? 'aprobada' : 'no aprobada' }}.
                </app-aviso>
              }

              <div class="campo">
                <label [for]="'porcentaje-' + p.id">Desempeño <span class="req" aria-hidden="true">*</span></label>
                <app-contador
                  etiqueta="Desempeño"
                  [idControl]="'porcentaje-' + p.id"
                  [ayudaId]="'porcentaje-' + p.id + '-ayuda'"
                  [min]="0"
                  [max]="100"
                  [paso]="1"
                  unidad="%"
                  [requerido]="true"
                  [formControl]="control"
                />
                <p class="campo__mensaje" [id]="'porcentaje-' + p.id + '-ayuda'">
                  Porcentaje de 0 a 100 (hasta dos decimales). La práctica queda «aprobada» desde {{ minimo }} % y «no aprobada» por debajo (Art. 339).
                </p>
              </div>

              <div class="medidor" [class.ok]="aprobada()" role="img" [attr.aria-label]="'Porcentaje de desempeño: ' + valor() + ' %'">
                <span class="g" [style.width.%]="valor()"></span><span class="u"></span>
              </div>

              <div class="resultado">
                <strong>Resultado estimado:</strong>
                <span class="resultado" aria-live="polite">
                  <app-insignia [tipo]="aprobada() ? 'ok' : 'bad'" [texto]="aprobada() ? 'Aprobada' : 'No aprobada'" />
                  <span>{{ valor() }} % {{ aprobada() ? '(desde ' + minimo + ' % se aprueba)' : '(por debajo de ' + minimo + ' %)' }}</span>
                </span>
              </div>

              <div class="acciones-fila">
                <button type="button" class="boton" [disabled]="!!registrada() || guardando()" (click)="guardar(p.id)">
                  {{ guardando() ? 'Guardando…' : 'Guardar evaluación' }}
                </button>
                <a class="boton-secundario" [routerLink]="rutaEvaluacion">Otras prácticas</a>
              </div>
            </div>
          </app-tarjeta>

          <app-tarjeta titulo="Qué exige el servidor" [span]="4">
            <dl class="dl">
              <dt>Estado</dt>
              <dd>Práctica en revisión final</dd>
              <dt>Informe del estudiante</dt>
              <dd>Última versión validada</dd>
              <dt>Informe externo</dt>
              <dd>{{ p.tipo === 'comunitaria' ? 'Informe del proyecto de vinculación' : 'Informe del tutor de entidad' }}</dd>
              <dt>Regla</dt>
              <dd>Aprobada desde {{ minimo }} % (RF-17, Art. 339)</dd>
            </dl>
            <div class="acciones-fila">
              <a class="boton-secundario boton-sm" [routerLink]="pendientes">Ir a pendientes</a>
            </div>
          </app-tarjeta>
        </div>
      }
    } @else if (e.tipo === 'vacio') {
      <app-estado-pantalla
        [estado]="e"
        vacioTitulo="Sin prácticas asignadas"
        vacioTexto="No tienes prácticas asignadas para evaluar en este momento."
      />
      <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
    } @else {
      <app-estado-pantalla [estado]="e" />
      @if (e.tipo !== 'cargando') {
        <a class="boton-secundario boton-sm volver" [routerLink]="pendientes">Volver a pendientes de revisión</a>
      }
    }
  `,
  styleUrl: './pantalla.css',
})
export class EvaluacionFinalReal {
  private readonly api = inject(TutorAcademicoHttp);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly rutaEvaluacion = RUTA_EVALUACION;
  protected readonly pendientes = RUTA_PENDIENTES;
  protected readonly minimo = MINIMO_APROBACION;
  protected readonly insigniaInforme = insigniaEstado;
  protected readonly fecha = (f: string) => formatoFecha(f.slice(0, 10));

  protected readonly estado = signal<EstadoUi<VistaReal>>(cargando());
  protected readonly control = new FormControl<number | null>(70);
  private readonly bruto = toSignal(this.control.valueChanges, { initialValue: 70 });
  protected readonly valor = computed(() => {
    const n = Number(this.bruto());
    if (Number.isNaN(n)) return 0;
    return Math.max(0, Math.min(100, n));
  });
  protected readonly aprobada = computed(() => this.valor() >= MINIMO_APROBACION);
  protected readonly errores = signal<string[]>([]);
  protected readonly guardando = signal(false);
  protected readonly registrada = signal<EvaluacionFinalDto | null>(null);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const raw = params.get('p');
      this.errores.set([]);
      this.registrada.set(null);
      this.guardando.set(false);
      this.control.enable({ emitEvent: false });
      this.control.setValue(70);

      if (raw === null || raw.trim() === '') {
        this.cargarLista();
        return;
      }
      const id = idDeParam(raw);
      if (id === null) {
        this.estado.set(estadoDeError(new ApiError(400, 'validacion', 'El identificador de práctica no es válido.')));
        return;
      }
      this.cargarDetalle(id);
    });
  }

  protected tipoPractica(tipo: PracticaResumenReal['tipo']): string {
    return tipo === 'comunitaria' ? 'Servicio comunitario' : 'Laboral';
  }

  protected estadoPractica(estado: string): { tipo: TipoInsignia; texto: string } {
    return ESTADO_PRACTICA[estado] ?? { tipo: 'info', texto: estado };
  }

  private cargarLista(): void {
    this.estado.set(cargando());
    this.api
      .practicas()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => this.estado.set(lista.length ? exito({ modo: 'lista', practicas: lista }) : vacio()),
        error: (e: unknown) => this.estado.set(estadoDeError(e)),
      });
  }

  private cargarDetalle(practicaId: number): void {
    this.estado.set(cargando());
    const informe$ = this.api.informe(practicaId).pipe(
      catchError((err: unknown) => (err instanceof ApiError && err.status === 404 ? of(null) : throwError(() => err))),
    );
    forkJoin({
      practica: this.api.practica(practicaId),
      informe: informe$,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ practica, informe }) => this.estado.set(exito({ modo: 'detalle', practica, informe })),
        error: (e: unknown) => this.estado.set(estadoDeError(e)),
      });
  }

  protected guardar(practicaId: number): void {
    const raw = this.control.value;
    if (raw === null || raw === undefined || Number.isNaN(Number(raw))) {
      this.errores.set(['El porcentaje de desempeño es obligatorio y debe estar entre 0 y 100.']);
      return;
    }
    this.errores.set([]);
    this.guardando.set(true);
    this.api
      .registrarEvaluacion(practicaId, raw)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.guardando.set(false);
          this.registrada.set(r);
          this.control.disable({ emitEvent: false });
        },
        error: (e: unknown) => {
          this.guardando.set(false);
          if (e instanceof ApiError) {
            const campos = Object.values(e.campos).flat();
            this.errores.set(campos.length ? campos : [e.detail || mensajeDeError(e)]);
            return;
          }
          this.errores.set(['No se pudo registrar la evaluación final.']);
        },
      });
  }
}
