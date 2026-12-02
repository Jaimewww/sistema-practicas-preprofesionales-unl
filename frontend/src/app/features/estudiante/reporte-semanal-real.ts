import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { distinctUntilChanged, map, Subscription } from 'rxjs';
import { aApiError } from '../../core/api/api-error.interceptor';
import { ApiError } from '../../core/api/envelope';
import { formatoFecha } from '../../core/demo';
import { cargando, exito, inicial, type EstadoUi } from '../../core/estado-ui';
import { estadoDeError, mensajeDeError } from '../../core/errores';
import { Aviso, Insignia, Tarjeta } from '../../shared/ui';
import type { EvidenciaReal } from '../tutor-academico/tutor-academico.http';
import { textoReporte, tipoReporte } from './estudiante.util';
import { errorDeEvidencias, ReportesEstudianteHttp, type ReporteEstudiante } from './reportes-estudiante.http';
import { EstadoPantalla } from './ui/estado-pantalla';

/** `?r=`/`?p=` como id positivo; `null` cuando falta: en modo real no se inventa nada del demo. */
function idDeParam(valor: string | null): number | null {
  const id = Number(valor);
  return valor !== null && valor.trim() !== '' && Number.isInteger(id) && id > 0 ? id : null;
}

/** Un 400 trae los mensajes por campo; el resto conserva el mensaje del API. */
export function mensajeDeEnvio(e: unknown): string {
  const error = aApiError(e);
  const campos = Object.values(error.campos).flat();
  return campos.length > 0 ? campos.join(' ') : mensajeDeError(error);
}

/**
 * E5 real · reporte semanal (`?r=` reporte, `?p=` práctica) desde `GET /reportes/{id}/`:
 * actividades, estado, devolución, confirmación de la entidad y evidencias por versión,
 * descargadas como blob autenticado. Un reporte devuelto se puede reenviar con PDF nuevos.
 */
@Component({
  selector: 'app-reporte-semanal-real',
  imports: [RouterLink, Tarjeta, Insignia, Aviso, EstadoPantalla],
  template: `
    @if (reenviado()) {
      <app-aviso tipo="ok">Reporte reenviado: quedó «en revisión» de su tutor académico.</app-aviso>
    }
    @let e = estado();
    @if (e.tipo === 'exito') {
      @let r = e.datos;
      <div class="grilla">
        <app-tarjeta [titulo]="'Reporte semanal · Semana ' + r.semana" [sub]="'Registrado el ' + fecha(r.fecha_registro) + '.'" [span]="r.estado === 'devuelto' ? 8 : 12">
          <app-insignia acciones [tipo]="tipoReporte(r.estado)" [texto]="textoReporte(r.estado)" />
          <div class="cuerpo">
            <dl class="detalle">
              <dt>Horas reportadas</dt>
              <dd>{{ r.horas_reportadas }} h</dd>
              <dt>Actividades</dt>
              <dd class="actividades-texto">{{ r.actividades }}</dd>
              <dt>Entidad receptora</dt>
              <dd>{{ r.confirmacion ? 'Confirmado por la entidad el ' + fecha(r.confirmacion.fecha) : 'Pendiente de confirmación de la entidad' }}</dd>
            </dl>
            @if (r.estado === 'devuelto' && r.devolucion) {
              <div class="cita">
                <strong>Observación de su tutor académico</strong>
                <p>{{ r.devolucion.observacion }}</p>
              </div>
            }
            @for (grupo of porVersion(r); track grupo.version) {
              <div class="version">
                <h4>Versión {{ grupo.version }}{{ grupo.version === r.version ? ' · actual' : '' }}</h4>
                <ul class="archivos">
                  @for (ev of grupo.evidencias; track ev.id) {
                    <li>
                      <button type="button" class="vinculo" [disabled]="descargando().has(ev.id)" (click)="descargar(ev)">
                        {{ descargando().has(ev.id) ? 'Descargando…' : ev.nombre }}
                      </button>
                      <span class="tam">{{ kb(ev.tamano_bytes) }}</span>
                      @if (fallos()[ev.id]; as m) {
                        <app-aviso tipo="bad"><span role="alert">{{ m }}</span></app-aviso>
                      }
                    </li>
                  }
                </ul>
              </div>
            } @empty {
              <p class="texto">Sin evidencias adjuntas.</p>
            }
          </div>
        </app-tarjeta>
        @if (r.estado === 'devuelto') {
          <app-tarjeta titulo="Corregir y reenviar" [span]="4">
            <form class="cuerpo" (submit)="$event.preventDefault(); reenviar(r)" novalidate>
              <div class="campo">
                <label for="evidencias">PDF corregidos (opcional)</label>
                <input id="evidencias" type="file" multiple accept="application/pdf,.pdf" (change)="archivos.set(lista($any($event.target).files))" />
                <p class="campo__mensaje">Solo PDF, hasta 5 MB cada uno. Sin archivos se reenvía el reporte tal cual.</p>
              </div>
              @if (errorEnvio()) {
                <app-aviso tipo="bad"><span role="alert">{{ errorEnvio() }}</span></app-aviso>
              }
              <button class="boton" type="submit" [disabled]="enviando()">{{ enviando() ? 'Enviando…' : 'Reenviar a revisión' }}</button>
            </form>
          </app-tarjeta>
        }
      </div>
    } @else if (e.tipo === 'inicial') {
      <app-tarjeta titulo="Reporte semanal">
        <div class="cuerpo">
          <p class="texto">Elegí un reporte desde la lista de reportes semanales de su práctica.</p>
          <a class="boton" routerLink="/estudiante/practica/reportes" [queryParams]="{ p: practicaId() }">Ver los reportes semanales</a>
        </div>
      </app-tarjeta>
    } @else {
      <app-estado-pantalla [estado]="e" />
    }
  `,
  styleUrls: ['./pantalla.css', './reporte-semanal.css'],
  styles: `
    .actividades-texto {
      white-space: pre-line;
    }
    .vinculo {
      overflow-wrap: anywhere;
      text-align: left;
      font-weight: 700;
      color: var(--color-enlace);
    }
  `,
})
export class ReporteSemanalReal {
  private readonly api = inject(ReportesEstudianteHttp);
  /** Pedidos en curso del reporte mostrado; se cancelan si cambia la consulta. */
  private pedidos = new Subscription();
  private readonly id = signal<number | null>(null);
  protected readonly practicaId = signal<number | null>(null);

  protected readonly estado = signal<EstadoUi<ReporteEstudiante>>(inicial());
  protected readonly descargando = signal<ReadonlySet<number>>(new Set());
  protected readonly fallos = signal<Record<number, string>>({});
  protected readonly archivos = signal<File[]>([]);
  protected readonly enviando = signal(false);
  protected readonly errorEnvio = signal('');
  protected readonly reenviado = signal(false);

  protected readonly tipoReporte = tipoReporte;
  protected readonly textoReporte = textoReporte;

  constructor() {
    // `?r=`/`?p=` pueden cambiar sin recrear el componente: nada del reporte anterior se reutiliza.
    inject(ActivatedRoute)
      .queryParamMap.pipe(
        map((q) => ({ r: idDeParam(q.get('r')), p: idDeParam(q.get('p')) })),
        distinctUntilChanged((a, b) => a.r === b.r && a.p === b.p),
        takeUntilDestroyed(),
      )
      .subscribe(({ r, p }) => {
        this.pedidos.unsubscribe();
        this.pedidos = new Subscription();
        this.estado.set(inicial());
        this.descargando.set(new Set());
        this.fallos.set({});
        this.archivos.set([]);
        this.enviando.set(false);
        this.errorEnvio.set('');
        this.reenviado.set(false);
        this.id.set(r);
        this.practicaId.set(p);
        this.cargar();
      });
  }

  private cargar(): void {
    const id = this.id();
    if (id === null) return;
    this.estado.set(cargando());
    this.pedidos.add(this.api.reporte(id).subscribe({
      next: (r) => this.estado.set(exito(r)),
      error: (e: unknown) => this.estado.set(estadoDeError(e)),
    }));
  }

  /** Evidencias agrupadas por versión, la más nueva primero (el API trae todas las versiones). */
  protected porVersion(r: ReporteEstudiante): { version: number; evidencias: EvidenciaReal[] }[] {
    const versiones = [...new Set(r.evidencias.map((ev) => ev.version))].sort((a, b) => b - a);
    return versiones.map((version) => ({ version, evidencias: r.evidencias.filter((ev) => ev.version === version) }));
  }

  protected lista(archivos: FileList | File[] | null): File[] {
    return Array.from(archivos ?? []);
  }

  /** Descarga el PDF por el cliente autenticado y lo guarda con un `<a download>` temporal. */
  protected descargar(ev: EvidenciaReal): void {
    if (this.descargando().has(ev.id)) return;
    this.descargando.update((s) => new Set(s).add(ev.id));
    this.fallos.update(({ [ev.id]: _, ...resto }) => resto);
    const terminar = () =>
      this.descargando.update((s) => {
        const n = new Set(s);
        n.delete(ev.id);
        return n;
      });
    this.pedidos.add(this.api.descargarEvidencia(ev.descarga).subscribe({
      next: (blob) => {
        terminar();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = ev.nombre;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        // Revocar en el mismo tick puede cortar la descarga en algunos navegadores (como en `coordinador/csv.util.ts`).
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (e: unknown) => {
        terminar();
        this.fallos.update((f) => ({ ...f, [ev.id]: e instanceof ApiError && e.detail ? e.detail : 'No se pudo descargar el archivo.' }));
      },
    }));
  }

  protected reenviar(r: ReporteEstudiante): void {
    const archivos = this.archivos();
    const error = errorDeEvidencias(archivos, false);
    this.errorEnvio.set(error ?? '');
    if (error !== null || this.enviando()) return;
    this.enviando.set(true);
    this.pedidos.add(this.api.reenviar(r.id, archivos).subscribe({
      next: () => {
        this.enviando.set(false);
        this.archivos.set([]);
        this.reenviado.set(true);
        this.cargar();
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.errorEnvio.set(mensajeDeEnvio(e));
      },
    }));
  }

  protected kb(bytes: number): string {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  /** `2026-11-22T10:00:00Z` → `22/11/2026`. */
  protected fecha(iso: string): string {
    return formatoFecha(iso.slice(0, 10));
  }
}
