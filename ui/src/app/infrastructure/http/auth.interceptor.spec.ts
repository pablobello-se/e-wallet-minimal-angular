import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { SessionStore } from '../../application/ports/session-store';
import { authInterceptor } from './auth.interceptor';

const BASE = 'http://localhost:3000';

class MemorySessionStore extends SessionStore {
  token: string | null = 'fake-token-user-1';
  getToken() {
    return this.token;
  }
  setToken(token: string) {
    this.token = token;
  }
  clear() {
    this.token = null;
  }
}

describe('authInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let session: MemorySessionStore;
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    session = new MemorySessionStore();
    router = jasmine.createSpyObj<Router>('Router', ['navigate'], { url: '/transferir' });
    router.navigate.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: SessionStore, useValue: session },
        { provide: Router, useValue: router },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controller.verify());

  it('agrega el token a los requests hacia la API', () => {
    void firstValueFrom(http.get(`${BASE}/accounts`));

    const req = controller.expectOne(`${BASE}/accounts`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer fake-token-user-1');
    req.flush({ accounts: [] });
  });

  it('no manda el token a otros dominios', () => {
    void firstValueFrom(http.get('https://otro-sitio.com/datos'));

    const req = controller.expectOne('https://otro-sitio.com/datos');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('ante un 401, limpia la sesión y redirige al login guardando a dónde iba', async () => {
    const result = firstValueFrom(http.get(`${BASE}/accounts`));

    controller.expectOne(`${BASE}/accounts`).flush({ error: 'Invalid token' }, { status: 401, statusText: 'Unauthorized' });

    await expectAsync(result).toBeRejected();
    expect(session.token).toBe(null);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/transferir' } });
  });

  it('el 401 del login son credenciales inválidas: no limpia ni redirige', async () => {
    const result = firstValueFrom(http.post(`${BASE}/auth/login`, { email: 'a@b.com', password: 'x' }));

    const req = controller.expectOne(`${BASE}/auth/login`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ error: 'Invalid email or password' }, { status: 401, statusText: 'Unauthorized' });

    await expectAsync(result).toBeRejected();
    expect(session.token).toBe('fake-token-user-1');
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
