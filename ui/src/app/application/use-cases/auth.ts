import { AuthGateway, User } from '../ports/auth-gateway';
import { toDomainError } from '../ports/operation-failed';
import { SessionStore } from '../ports/session-store';
import { attempt, Result } from './result';

/** Inicia sesión. Un `unauthorized` acá significa credenciales inválidas, no sesión vencida. */
export class Login {
  constructor(
    private readonly auth: AuthGateway,
    private readonly session: SessionStore,
  ) {}

  execute(email: string, password: string): Promise<Result<User>> {
    return attempt(async () => {
      const { token, user } = await this.auth.login(email, password);
      this.session.setToken(token);
      return user;
    });
  }
}

export class Logout {
  constructor(private readonly session: SessionStore) {}

  execute(): void {
    this.session.clear();
  }
}

/**
 * Al cargar la app, valida el token guardado con `GET /auth/me`.
 * - Sin token, o con un token inválido: no hay sesión (`null`), y se limpia lo guardado.
 * - Sin conexión: se informa el error y se conserva el token, porque puede seguir siendo válido.
 */
export class RestoreSession {
  constructor(
    private readonly auth: AuthGateway,
    private readonly session: SessionStore,
  ) {}

  async execute(): Promise<Result<User | null>> {
    if (!this.session.getToken()) return { ok: true, value: null };
    try {
      return { ok: true, value: await this.auth.currentUser() };
    } catch (reason) {
      const error = toDomainError(reason);
      if (error.kind === 'unauthorized') {
        this.session.clear();
        return { ok: true, value: null };
      }
      return { ok: false, error };
    }
  }
}
