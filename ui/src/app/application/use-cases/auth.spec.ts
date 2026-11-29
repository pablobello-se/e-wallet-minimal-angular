import { fail, FakeAuthGateway, FakeSessionStore } from '../testing/fakes';
import { Login, Logout, RestoreSession } from './auth';

const user = { id: 'user-1', email: 'demo@example.com', name: 'Usuario Demo' };

describe('casos de uso de sesión', () => {
  let auth: FakeAuthGateway;
  let session: FakeSessionStore;

  beforeEach(() => {
    auth = new FakeAuthGateway();
    session = new FakeSessionStore();
  });

  describe('Login', () => {
    it('con credenciales válidas, guarda el token y devuelve el usuario', async () => {
      auth.loginResult = () => Promise.resolve({ token: 'fake-token-user-1', user });

      expect(await new Login(auth, session).execute('demo@example.com', 'demo123')).toEqual({ ok: true, value: user });
      expect(session.getToken()).toBe('fake-token-user-1');
    });

    it('con credenciales inválidas, no guarda nada', async () => {
      const result = await new Login(auth, session).execute('demo@example.com', 'mal');

      expect(result).toEqual({ ok: false, error: { kind: 'unauthorized' } });
      expect(session.getToken()).toBe(null);
    });
  });

  describe('RestoreSession', () => {
    it('sin token, no hay sesión y no consulta la API', async () => {
      expect(await new RestoreSession(auth, session).execute()).toEqual({ ok: true, value: null });
      expect(auth.currentUserCalls).toBe(0);
    });

    it('con un token válido, devuelve el usuario', async () => {
      session.token = 'fake-token-user-1';
      auth.currentUserResult = () => Promise.resolve(user);

      expect(await new RestoreSession(auth, session).execute()).toEqual({ ok: true, value: user });
    });

    it('con un token inválido, limpia la sesión', async () => {
      session.token = 'viejo';

      expect(await new RestoreSession(auth, session).execute()).toEqual({ ok: true, value: null });
      expect(session.getToken()).toBe(null);
    });

    it('sin conexión, informa el error y conserva el token', async () => {
      session.token = 'fake-token-user-1';
      auth.currentUserResult = () => Promise.reject(fail({ kind: 'network' }));

      expect(await new RestoreSession(auth, session).execute()).toEqual({ ok: false, error: { kind: 'network' } });
      expect(session.getToken()).toBe('fake-token-user-1');
    });
  });

  it('Logout limpia la sesión', () => {
    session.token = 'fake-token-user-1';

    new Logout(session).execute();

    expect(session.getToken()).toBe(null);
  });
});
