import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiClient } from '../core/api/api-client';
import { aApiError } from '../core/api/api-error.interceptor';
import { TIPOS_ALERTA } from '../core/demo';
import { mensajeDeError } from '../core/errores';

/**
 * Alerta activa tal como la devuelve `GET /alertas/` (apps/alertas/api.py):
 * solo el id, el tipo, la práctica y la fecha; la consulta ya viene acotada por
 * el servidor al rol de la sesión. No se inventan campos ni se marca como leída.
 */
export interface AlertaActiva {
  id: number;
  tipo: string;
  practica_id: number;
  fecha: string;
}

type EstadoAlertas =
  | { tipo: 'inicial' }
  | { tipo: 'cargando' }
  | { tipo: 'exito'; alertas: AlertaActiva[] }
  | { tipo: 'vacio' }
  | { tipo: 'error'; mensaje: string };

/** Los tipos que hoy existen, con la etiqueta legible que ya usa la app. */
const ETIQUETAS: Record<string, string> = TIPOS_ALERTA;

/**
 * Campana de notificaciones (S3): alertas activas de solo lectura.
 *
 * En modo real la primera apertura pide `GET /alertas/` con el `ApiClient`
 * autenticado y lo cargado se reutiliza al cerrar y volver a abrir; la carga,
 * el vacío y el error se pintan distintos, y el error ofrece reintentar. Sin
 * respuesta no se inventan notificaciones. En modo demo no hay ninguna petición:
 * se conserva la insignia del prototipo y se avisa de que es una demostración.
 */
@Component({
  selector: 'app-notificaciones',
  templateUrl: './notificaciones.html',
  styleUrl: './notificaciones.css',
  host: { '(document:keydown.escape)': 'cerrar()' },
})
export class Notificaciones {
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);

  /** `DEMO_MODE` del armazón; en demo no se consulta la API. */
  readonly modoDemo = input(false);
  /** Notificaciones del prototipo para la insignia; solo se pinta en demo. */
  readonly cantidadDemo = input(0);

  readonly abierto = signal(false);
  private readonly estado = signal<EstadoAlertas>({ tipo: 'inicial' });

  protected readonly tipo = computed(() => this.estado().tipo);
  protected readonly alertas = computed(() => {
    const e = this.estado();
    return e.tipo === 'exito' ? e.alertas : [];
  });
  protected readonly mensaje = computed(() => {
    const e = this.estado();
    return e.tipo === 'error' ? e.mensaje : '';
  });
  /** Conteo real de alertas activas; vacío mientras no haya datos del servidor. */
  protected readonly resumen = computed(() => {
    const total = this.alertas().length;
    if (this.tipo() !== 'exito') return '';
    return total === 1 ? '1 alerta activa' : `${total} alertas activas`;
  });
  protected readonly insignia = computed(() => (this.modoDemo() ? this.cantidadDemo() : 0));
  protected readonly etiquetaBoton = computed(() => {
    const nuevas = this.insignia();
    return nuevas > 0 ? `Notificaciones: ${nuevas} nuevas` : 'Notificaciones';
  });

  protected readonly etiquetaTipo = (tipo: string): string => ETIQUETAS[tipo] ?? tipo;

  alternar(): void {
    const abrir = !this.abierto();
    this.abierto.set(abrir);
    if (abrir) this.cargarSiHaceFalta();
  }

  cerrar(): void {
    this.abierto.set(false);
  }

  /** Una sola petición por primera apertura; cerrar y reabrir reutiliza lo cargado. */
  private cargarSiHaceFalta(): void {
    if (this.modoDemo() || this.estado().tipo !== 'inicial') return;
    this.cargar();
  }

  protected cargar(): void {
    if (this.estado().tipo === 'cargando') return;
    this.estado.set({ tipo: 'cargando' });
    this.api
      .get<AlertaActiva[]>('/alertas/')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (alertas) =>
          this.estado.set(alertas.length > 0 ? { tipo: 'exito', alertas } : { tipo: 'vacio' }),
        error: (error: unknown) =>
          this.estado.set({ tipo: 'error', mensaje: mensajeDeError(aApiError(error)) }),
      });
  }
}
