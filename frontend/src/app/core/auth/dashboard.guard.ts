import { InjectionToken, inject } from '@angular/core';
import { Router, type CanActivateChildFn } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { accountMenu, rutaTablero } from '../../layout/menu-roles';
import { SesionService } from './sesion.service';

export const DEMO_MODE = new InjectionToken<boolean>('Demo mode', {
  factory: () => environment.useMock,
});

/**
 * Decide la ruta con el perfil ya disponible (resultado observado del guard):
 * sin menú -> /login; ruta de otro rol -> su tablero; ruta propia -> se conserva.
 */
function decidirRuta(
  route: Parameters<CanActivateChildFn>[0],
  router: Router,
  session: SesionService,
): boolean | ReturnType<Router['createUrlTree']> {
  const profile = session.perfil();
  const menu = profile && session.autenticado() ? accountMenu(profile.rol) : undefined;
  if (!menu) return router.createUrlTree(['/login']);

  const section = route.pathFromRoot[2];
  if (section?.data['role'] === menu.clave || section?.url[0]?.path === menu.prefijo) return true;
  return router.createUrlTree([rutaTablero(menu)]);
}

/** Restaura la cookie del navegador solo cuando la memoria está vacía; el error no sale. */
function restaurarSiHaceFalta(
  route: Parameters<CanActivateChildFn>[0],
  router: Router,
  session: SesionService,
): Observable<boolean | ReturnType<Router['createUrlTree']>> {
  if (session.autenticado()) return of(decidirRuta(route, router, session));
  return session.restaurarSesion().pipe(
    map(() => decidirRuta(route, router, session)),
    catchError(() => of(router.createUrlTree(['/login']))),
  );
}

/**
 * Client-side navigation only. The API still enforces all permissions.
 *
 * Antes de decidir, si la memoria está vacía espera **una** restauración con la
 * cookie HttpOnly (compartida entre guardas) y pide `/me/`; así una recarga en una
 * URL profunda conserva la ruta y su query. El demo nunca restaura.
 */
export const dashboardGuard: CanActivateChildFn = (route) => {
  if (inject(DEMO_MODE)) return true;

  return restaurarSiHaceFalta(route, inject(Router), inject(SesionService));
};
