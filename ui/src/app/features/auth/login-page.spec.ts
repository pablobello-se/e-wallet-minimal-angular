import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';

import { SessionStore } from '../../application/ports/session-store';
import { Deferred, fail, FakeAuthGateway, FakeSessionStore } from '../../application/testing/fakes';
import { Login, Logout, RestoreSession } from '../../application/use-cases/auth';
import { Session } from '../../application/ports/auth-gateway';
import { LoginPage } from './login-page';

const user = { id: 'user-1', email: 'demo@example.com', name: 'Usuario Demo' };

describe('LoginPage', () => {
  let auth: FakeAuthGateway;
  let session: FakeSessionStore;

  const setup = async (returnUrl: string | null = null) => {
    auth = new FakeAuthGateway();
    session = new FakeSessionStore();
    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([]),
        { provide: SessionStore, useValue: session },
        { provide: RestoreSession, useValue: new RestoreSession(auth, session) },
        { provide: Login, useValue: new Login(auth, session) },
        { provide: Logout, useValue: new Logout(session) },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}) } },
        },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const type = (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = async () => {
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, router, type, submit };
  };

  it('con credenciales inválidas, muestra el error sin guardar sesión', async () => {
    const { el, type, submit } = await setup();
    type('input[type=email]', 'demo@example.com');
    type('input[type=password]', 'mal');

    await submit();

    expect(el.querySelector('[role=alert]')?.textContent).toContain('Email o contraseña incorrectos.');
    expect(session.getToken()).toBe(null);
  });

  it('deshabilita el botón mientras envía', async () => {
    const { fixture, el, type } = await setup();
    const pending = new Deferred<Session>();
    auth.loginResult = () => pending.promise;
    type('input[type=email]', 'demo@example.com');
    type('input[type=password]', 'demo123');

    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();

    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    pending.resolve({ token: 'fake-token-user-1', user });
    await fixture.whenStable();
  });

  it('con credenciales válidas, guarda la sesión y vuelve a donde iba el usuario', async () => {
    const { router, type, submit } = await setup('/transferir');
    auth.loginResult = () => Promise.resolve({ token: 'fake-token-user-1', user });
    type('input[type=email]', 'demo@example.com');
    type('input[type=password]', 'demo123');

    await submit();

    expect(session.getToken()).toBe('fake-token-user-1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/transferir');
  });

  it('con el formulario incompleto, no envía', async () => {
    const { submit } = await setup();
    let calls = 0;
    auth.loginResult = () => {
      calls++;
      return Promise.reject(fail({ kind: 'unauthorized' }));
    };

    await submit();

    expect(calls).toBe(0);
  });
});
