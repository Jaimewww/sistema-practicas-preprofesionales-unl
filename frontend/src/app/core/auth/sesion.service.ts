import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  defer,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { ApiClient } from '../api/api-client';
import { ApiError } from '../api/envelope';
import { DEMO_MODE } from './dashboard.guard';

/** Perfil de la cuenta autenticada, tal como lo devuelve `GET /me/`. */
export interface AccountProfile {
  nombre: string;
  rol: string;
}

/** Lo único que devuelve la API del navegador: el refresh vive en una cookie. */
interface Acceso {
  access: string;
}

const SESION = '/auth/session/';
const RENOVACION = '/auth/session/refresh/';
const CIERRE = '/auth/session/logout/';
const MENSAJE_SIN_SESION = 'La sesión no está iniciada.';

/**
 * Sesión del navegador (F-003, S2).          RESPONSABLE: Jaime
 *
 * Endpoints de cookie: `POST /auth/session/` (login con `{email, password}`),
 * `POST /auth/session/refresh/` y `POST /auth/session/logout/`. La API responde
 * solo `data.access`: el refresh rotatorio viaja en una cookie `HttpOnly` que
 * JavaScript no lee ni guarda, tampoco en un signal. Al recargar, el guard pide
 * una restauración —una sola vez— antes de aplicar el rol de la ruta.
 *
 * El access sigue solo en memoria (signals), nunca en `sessionStorage` ni
 * `localStorage`. `authInterceptor` renueva con la cookie ante un 401 y las
 * rutas de sesión quedan fuera del reintento para no formar un bucle.
 *
 * La restauración arranca al inyectarse el servicio antes de la primera navegación
 * resuelta y la guarda se suscribe a esa misma petición: así una recarga no espera
 * a que se cargue el trozo perezoso de la ruta para pedir la cookie, y sigue
 * habiendo un solo intento. Pasada la primera navegación, la restauración la pide
 * la propia guarda cuando la memoria está vacía (el demo nunca restaura).
 */
@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly api = inject(ApiClient);

  private readonly access = signal<string | null>(null);
  private readonly profile = signal<AccountProfile | null>(null);

  readonly perfil = this.profile.asReadonly();
  readonly accessToken = this.access.asReadonly();
  readonly autenticado = computed(() => this.access() !== null);

  /** Renovación compartida: dos refresh en paralelo rotarían dos veces la cookie. */
  private refrescoEnCurso: Observable<void> | null = null;
  /** Restauración compartida por todas las guardas de una misma navegación. */
  private restauracionEnCurso: Observable<void> | null = null;
  private restauracionIntentada = false;
  /** Cierre en curso: una respuesta tardía no puede resucitar la sesión. */
  private cierreEnCurso: Observable<void> | null = null;
  /**
   * Generación de la sesión: cada limpieza la incrementa, así ninguna respuesta
   * emitida antes del cierre/logout vuelve a escribir señales.
   */
  private generacion = 0;

  constructor() {
    // El demo nunca restaura: su sesión es sintética y no hay cookie que pedir.
    if (inject(DEMO_MODE) || this.autenticado()) return;
    // Solo antes de la primera navegación resuelta: en una guarda posterior la
    // restauración la pide ella misma, y en /login no se pide una cookie que no se usa.
    if (inject(Router).navigated) return;
    // Después del constructor: el interceptor inyecta este mismo servicio y una
    // petición aquí dentro reentraría en su construcción. La guarda se suscribe a
    // esta misma restauración, así que sigue habiendo un solo intento.
    queueMicrotask(() => {
      if (!this.autenticado()) this.restaurarSesion().subscribe({ error: () => undefined });
    });
  }

  /**
   * Access vigente. `null` invalida la generación: limpia también el perfil y
   * descarta las respuestas que sigan en vuelo.
   */
  guardarTokens(access: string | null): void {
    if (access === null) {
      this.generacion += 1;
      this.access.set(null);
      this.profile.set(null);
      return;
    }
    this.access.set(access);
  }

  /**
   * `POST /auth/session/`: correo y contraseña -> `{access}` y cookie de refresh.
   * El refresh no pasa por JavaScript.
   */
  iniciarSesion(correo: string, clave: string): Observable<void> {
    return defer(() => {
      const generacion = this.generacion;
      return this.api
        .postSesion<Acceso>(SESION, { email: correo, password: clave })
        .pipe(
          tap(({ access }) => {
            if (this.generacion !== generacion) return;
            this.profile.set(null);
            this.guardarTokens(access);
            this.restauracionIntentada = false;
          }),
          map(() => undefined),
        );
    });
  }

  /** `GET /me/`: perfil (nombre y rol) de la cuenta que entró o se restauró. */
  cargarPerfil(): Observable<AccountProfile> {
    const generacion = this.generacion;
    return this.api.get<AccountProfile>('/me/').pipe(
      tap((profile) => {
        if (this.generacion === generacion) this.profile.set(profile);
      }),
    );
  }

  /**
   * `POST /auth/session/refresh/` con la cookie. Rota el refresh en el servidor y
   * actualiza solo el access en memoria. Si falla, la sesión ya no sirve.
   */
  refrescar(): Observable<void> {
    if (this.cierreEnCurso) {
      return throwError(() => new ApiError(401, 'no_autenticado', MENSAJE_SIN_SESION));
    }
    this.refrescoEnCurso ??= defer(() => {
      const generacion = this.generacion;
      return this.api.postSesion<Acceso>(RENOVACION).pipe(
        tap(({ access }) => {
          if (this.generacion === generacion) this.guardarTokens(access);
        }),
      );
    }).pipe(
      map(() => undefined),
      catchError((error: unknown) => {
        this.limpiarSesion();
        return throwError(() => error);
      }),
      finalize(() => {
        this.refrescoEnCurso = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refrescoEnCurso;
  }

  /**
   * Restaura la sesión al cargar la app con la memoria vacía: una sola vez,
   * compartida entre todas las guardas, con cookie + `/me/`. Sin cookie válida
   * limpia y falla; el guard decide el `/login`.
   */
  restaurarSesion(): Observable<void> {
    if (this.autenticado()) return of(undefined);
    if (this.restauracionEnCurso) return this.restauracionEnCurso;
    if (this.restauracionIntentada) {
      return throwError(() => new ApiError(401, 'no_autenticado', MENSAJE_SIN_SESION));
    }
    this.restauracionIntentada = true;
    this.restauracionEnCurso = this.refrescar().pipe(
      switchMap(() => this.cargarPerfil()),
      map(() => undefined),
      catchError((error: unknown) => {
        this.limpiarSesion();
        return throwError(() => error);
      }),
      finalize(() => {
        this.restauracionEnCurso = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.restauracionEnCurso;
  }

  /**
   * `POST /auth/session/logout/` con la cookie y después limpia la memoria. Espera
   * la renovación en curso para no revocar mientras rota la cookie; el cierre
   * local no depende de la red (si falla, se limpia igual). Repetirlo es inocuo.
   */
  cerrarSesion(): Observable<void> {
    this.cierreEnCurso ??= defer(() => {
      const renovacion = this.refrescoEnCurso;
      const espera = renovacion ? renovacion.pipe(catchError(() => of(undefined))) : of(undefined);
      return espera.pipe(switchMap(() => this.api.postSesion<void>(CIERRE)));
    }).pipe(
      catchError(() => of(undefined)),
      map(() => undefined),
      finalize(() => {
        this.limpiarSesion();
        this.restauracionIntentada = true;
        this.cierreEnCurso = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.cierreEnCurso;
  }

  /** Borra sesión y perfil en memoria (logout, refresh vencido o revocado). */
  limpiarSesion(): void {
    this.guardarTokens(null);
  }
}
