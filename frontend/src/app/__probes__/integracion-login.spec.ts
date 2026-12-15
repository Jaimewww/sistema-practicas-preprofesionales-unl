import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, withDisabledInitialNavigation, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { routes } from '../app.routes';
import { App } from '../app';
import { ApiError } from '../core/api/envelope';
import { DEMO_MODE } from '../core/auth/dashboard.guard';
import { SesionService } from '../core/auth/sesion.service';
import { ApiClient } from '../core/api/api-client';
import { Login } from '../features/auth/login/login';
import { accountMenu } from '../layout/menu-roles';

type Perfil = { nombre: string; rol: string } | null;
const EST: Perfil = { nombre: 'Luciana Mendieta', rol: 'estudiante' };
const COORD: Perfil = { nombre: 'Coordinador de Computación', rol: 'coordinador' };
const fake = (perfil: Perfil) => ({
  perfil: () => perfil,
  autenticado: () => !!perfil,
  iniciarSesion: () => of(undefined),
  cargarPerfil: () => of(perfil ?? undefined),
  limpiarSesion: () => undefined,
  refrescar: () => of(undefined),
  restaurarSesion: () => of(undefined),
  cerrarSesion: () => of(undefined),
});

function vista<T>(fixture: ComponentFixture<T>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

/** Campo del formulario por su etiqueta visible («Correo», «Contraseña»). */
function campo<T>(fixture: ComponentFixture<T>, etiqueta: string): HTMLInputElement {
  const form = vista(fixture).querySelector('form');
  if (form === null) throw new Error('El formulario de acceso no está en la vista.');
  const label = [...form.querySelectorAll('label')].find((candidata) =>
    candidata.textContent?.trim().startsWith(etiqueta),
  );
  if (label === undefined) throw new Error(`No hay un campo con la etiqueta «${etiqueta}».`);
  const id = label.getAttribute('for');
  const input = (id === null ? null : form.querySelector(`#${id}`)) ?? label.querySelector('input');
  if (input === null) throw new Error(`La etiqueta «${etiqueta}» no tiene un campo asociado.`);
  return input as HTMLInputElement;
}

function escribir<T>(fixture: ComponentFixture<T>, etiqueta: string, valor: string): void {
  const input = campo(fixture, etiqueta);
  input.value = valor;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

/** Envía el formulario como la persona: el evento `submit` del form real. */
function enviar<T>(fixture: ComponentFixture<T>): void {
  vista(fixture).querySelector('form')?.dispatchEvent(new Event('submit'));
}

async function app(perfil: Perfil, demo = false) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter(routes),
      provideHttpClient(),
      { provide: DEMO_MODE, useValue: demo },
      { provide: SesionService, useValue: fake(perfil) },
    ],
  });
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  return { fixture, router: TestBed.inject(Router) };
}

describe('S1/S2 guard real: deep links propias y cruce de roles', () => {
  it.each([
    '/estudiante',
    '/estudiante/mis-practicas',
    '/estudiante/plan',
    '/estudiante/practica',
    '/estudiante/practica/plan',
    '/estudiante/reportes/nuevo',
    '/reportes/nuevo',
  ])('estudiante conserva %s', async (url) => {
    const { router } = await app(EST);
    await router.navigateByUrl(url);
    expect(router.url).toBe(url);
  });

  it.each([['/coordinador'], ['/tutor-academico']])(
    'estudiante en %s -> /estudiante (sin bucle)',
    async (url) => {
      const { router } = await app(EST);
      await router.navigateByUrl(url);
      expect(router.url).toBe('/estudiante');
    },
  );

  it.each(['/estudiante/mis-practicas', '/reportes/nuevo', '/'])(
    'coordinador en %s -> /coordinador',
    async (url) => {
      const { router } = await app(COORD);
      await router.navigateByUrl(url);
      expect(router.url).toBe('/coordinador');
    },
  );

  it.each([
    'estudiante',
    'tutor_academico',
    'tutor_entidad',
    'coordinador',
    'director',
    'secretaria',
  ])('rol %s alcanza su tablero', async (rol) => {
    const menu = accountMenu(rol)!;
    expect(menu).toBeDefined();
    const { router } = await app({ nombre: 'Prueba', rol });
    await router.navigateByUrl(`/${menu.prefijo}`);
    expect(router.url).toBe(`/${menu.prefijo}`);
  });

  it.each(['/estudiante', '/estudiante/mis-practicas', '/reportes/nuevo', '/', '/coordinador'])(
    'sin sesión, %s -> /login',
    async (url) => {
      const { router } = await app(null);
      await router.navigateByUrl(url);
      expect(router.url).toBe('/login');
    },
  );
});

describe('S3 demo: guard no rebota', () => {
  it.each(['/estudiante/mis-practicas', '/coordinador', '/secretaria', '/reportes/nuevo'])(
    'demo sin sesión abre %s',
    async (url) => {
      const { router } = await app(null, true);
      await router.navigateByUrl(url);
      expect(router.url).toBe(url);
    },
  );

  it('demo pinta la persona de demostración del rol', async () => {
    const { fixture, router } = await app(null, true);
    await router.navigateByUrl('/coordinador');
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.usuario__nombre')?.textContent,
    ).toContain('Coordinador de Computación');
  });
});

describe('S4/S5 login real, sesión en memoria y armazón', () => {
  function loginCon(perfil: Perfil) {
    const posts: { ruta: string; cuerpo: unknown }[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withDisabledInitialNavigation()),
        provideHttpClient(),
        { provide: DEMO_MODE, useValue: false },
        {
          provide: ApiClient,
          useValue: {
            postSesion: (ruta: string, cuerpo: unknown) => {
              posts.push({ ruta, cuerpo });
              // La carga en frío de estas pruebas no tiene cookie: solo el login
              // entrega access; la restauración de fondo falla una vez.
              if (ruta === '/auth/session/refresh/') {
                return throwError(
                  () => new ApiError(401, 'no_autenticado', 'La sesión no está iniciada.'),
                );
              }
              return of({ access: 'a1' });
            },
            post: (ruta: string, cuerpo: unknown) => {
              posts.push({ ruta, cuerpo });
              return of(undefined);
            },
            get: () => of(perfil),
          },
        },
      ],
    });
    return {
      router: TestBed.inject(Router),
      sesion: TestBed.inject(SesionService),
      posts,
    };
  }

  it('el formulario pide Correo (type email) y manda {email, password} al API', async () => {
    const { router, posts } = loginCon({ nombre: 'Prueba', rol: 'estudiante' });
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    expect(campo(fixture, 'Correo').type).toBe('email');

    escribir(fixture, 'Correo', 'ana.torres@example.com');
    escribir(fixture, 'Contraseña', 'demo-ape006');
    enviar(fixture);
    for (let i = 0; i < 20 && router.url !== '/estudiante'; i++)
      await new Promise((r) => setTimeout(r, 10));

    expect(posts.filter((peticion) => peticion.ruta === '/auth/session/')).toEqual([
      {
        ruta: '/auth/session/',
        cuerpo: { email: 'ana.torres@example.com', password: 'demo-ape006' },
      },
    ]);
    expect(posts.some((peticion) => peticion.ruta === '/auth/token/')).toBe(false);
    expect(router.url).toBe('/estudiante');
  });

  it('la sesión sobrevive a la navegación y el armazón muestra la cuenta real', async () => {
    const { router, sesion } = loginCon({ nombre: 'Luciana Mendieta', rol: 'estudiante' });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await new Promise<void>((r) => sesion.iniciarSesion('u', 'c').subscribe(() => r()));
    await new Promise<void>((r) => sesion.cargarPerfil().subscribe(() => r()));
    expect(sesion.autenticado()).toBe(true);
    await router.navigateByUrl('/estudiante/mis-practicas');
    expect(router.url).toBe('/estudiante/mis-practicas');
    await router.navigateByUrl('/coordinador');
    expect(router.url).toBe('/estudiante');
    fixture.detectChanges();
    const vista = fixture.nativeElement as HTMLElement;
    expect(vista.querySelector('.usuario__nombre')?.textContent).toContain('Luciana Mendieta');
    expect(vista.querySelector('.campana b')).toBeNull();
  });

  it.each([
    ['estudiante', '/estudiante'],
    ['tutor_academico', '/tutor-academico'],
    ['tutor_entidad', '/tutor-entidad'],
    ['coordinador', '/coordinador'],
    ['director', '/director'],
    ['secretaria', '/secretaria'],
  ])('el login del rol %s navega a %s', async (rol, destino) => {
    const { router } = loginCon({ nombre: 'Prueba', rol });
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    escribir(fixture, 'Correo', 'u@example.com');
    escribir(fixture, 'Contraseña', 'c');
    enviar(fixture);
    for (let i = 0; i < 20 && router.url !== destino; i++)
      await new Promise((r) => setTimeout(r, 10));
    expect(router.url).toBe(destino);
  });

  it('rol sin tablero: no navega, avisa y limpia la sesión', async () => {
    const { router, sesion } = loginCon({ nombre: 'Analista', rol: 'analista' });
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    escribir(fixture, 'Correo', 'u@example.com');
    escribir(fixture, 'Contraseña', 'c');
    enviar(fixture);
    await new Promise((r) => setTimeout(r, 50));
    fixture.detectChanges();
    expect(router.url).toBe('/');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'no tiene un tablero habilitado',
    );
    expect(sesion.autenticado()).toBe(false);
  });
});

describe('S6 colisiones y banner', () => {
  it('sin rutas duplicadas y /login fuera del tablero', () => {
    const hijos = routes.find((r) => r.path === '' && r.component)!.children!;
    const paths = hijos.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).not.toContain('login');
    expect(routes[0].path).toBe('login');
  });

  it('el banner usa la foto JPG', async () => {
    const { fixture, router } = await app(null, true);
    await router.navigateByUrl('/coordinador');
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.banner--foto img.escena')
        ?.getAttribute('src'),
    ).toBe('/img/campus-unl.jpg');
  });
});
