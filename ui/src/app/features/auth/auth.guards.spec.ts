import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';

import { SessionStore } from '../../application/ports/session-store';
import { fail, FakeAuthGateway, FakeSessionStore } from '../../application/testing/fakes';
import { Login, Logout, RestoreSession } from '../../application/use-cases/auth';
import { authGuard, guestGuard } from './auth.guards';
import { AuthStore } from './auth.store';

const user = { id: 'user-1', email: 'demo@example.com', name: 'Usuario Demo' };

describe('guards de sesión', () => {
  let auth: FakeAuthGateway;
  let session: FakeSessionStore;

  const run = (guard: typeof authGuard, url = '/movimientos') =>
    TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    ) as Promise<boolean | UrlTree>;

  const urlOf = (result: boolean | UrlTree) =>
    result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;

  beforeEach(() => {
    auth = new FakeAuthGateway();
    session = new FakeSessionStore();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionStore, useValue: session },
        { provide: RestoreSession, useValue: new RestoreSession(auth, session) },
        { provide: Login, useValue: new Login(auth, session) },
        { provide: Logout, useValue: new Logout(session) },
      ],
    });
  });

  it('sin sesión, una ruta privada redirige al login recordando a dónde iba', async () => {
    expect(urlOf(await run(authGuard))).toBe('/login?returnUrl=%2Fmovimientos');
  });

  it('con un token válido (al recargar la página), deja pasar', async () => {
    session.token = 'fake-token-user-1';
    auth.currentUserResult = () => Promise.resolve(user);

    expect(await run(authGuard)).toBe(true);
    expect(TestBed.inject(AuthStore).userName()).toBe('Usuario Demo');
  });

  it('con un token inválido, limpia la sesión y redirige al login', async () => {
    session.token = 'viejo';

    expect(urlOf(await run(authGuard))).toBe('/login?returnUrl=%2Fmovimientos');
    expect(session.getToken()).toBe(null);
  });

  it('sin conexión al validar, conserva la sesión y deja pasar: las pantallas mostrarán el error', async () => {
    session.token = 'fake-token-user-1';
    auth.currentUserResult = () => Promise.reject(fail({ kind: 'network' }));

    expect(await run(authGuard)).toBe(true);
  });

  it('con sesión, el login redirige al inicio', async () => {
    session.token = 'fake-token-user-1';
    auth.currentUserResult = () => Promise.resolve(user);

    expect(urlOf(await run(guestGuard))).toBe('/');
  });

  it('si el interceptor limpió el token por un 401, el login se muestra (sin ida y vuelta a la home)', async () => {
    session.token = 'fake-token-user-1';
    auth.currentUserResult = () => Promise.resolve(user);
    expect(await run(authGuard)).toBe(true);

    session.clear(); // lo que hace el interceptor ante un 401

    expect(await run(guestGuard)).toBe(true);
    expect(TestBed.inject(AuthStore).userName()).toBe('');
  });

  it('valida la sesión una sola vez aunque la pidan varios guards', async () => {
    session.token = 'fake-token-user-1';
    auth.currentUserResult = () => Promise.resolve(user);

    await run(authGuard);
    await run(authGuard);

    expect(auth.currentUserCalls).toBe(1);
  });
});
