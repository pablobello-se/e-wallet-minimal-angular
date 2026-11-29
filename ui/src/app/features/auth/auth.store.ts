import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

import { User } from '../../application/ports/auth-gateway';
import { SessionStore } from '../../application/ports/session-store';
import { Login, Logout, RestoreSession } from '../../application/use-cases/auth';
import { Result } from '../../application/use-cases/result';

/**
 * Estado de la sesión para la UI. No tiene reglas: delega en los casos de uso y expone señales.
 *
 * El token guardado es la fuente de verdad; `user` es una copia para mostrar. Por eso `isSignedIn()`
 * siempre mira el token: si el interceptor lo limpió por un 401, el store se entera ahí y no hay un
 * ida y vuelta entre el login y la home.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly restoreSession = inject(RestoreSession);
  private readonly loginUseCase = inject(Login);
  private readonly logoutUseCase = inject(Logout);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  private readonly _user = signal<User | null>(null);
  /** No se pudo validar la sesión por falta de conexión: se conserva el token y se deja entrar. */
  private readonly _offline = signal(false);
  private restored: Promise<void> | null = null;

  readonly user = this._user.asReadonly();
  readonly userName = computed(() => this._user()?.name ?? '');

  /** Valida la sesión guardada una sola vez por carga de la app, aunque la pidan varios guards. */
  ensureRestored(): Promise<void> {
    this.restored ??= this.restoreSession.execute().then((result) => {
      if (result.ok) {
        this._user.set(result.value);
      } else {
        this._offline.set(result.error.kind === 'network');
      }
    });
    return this.restored;
  }

  isSignedIn(): boolean {
    if (!this.session.getToken()) {
      this._user.set(null);
      this._offline.set(false);
      return false;
    }
    return this._user() !== null || this._offline();
  }

  async login(email: string, password: string): Promise<Result<User>> {
    const result = await this.loginUseCase.execute(email, password);
    if (result.ok) {
      this._user.set(result.value);
      this._offline.set(false);
      this.restored = Promise.resolve();
    }
    return result;
  }

  logout(): void {
    this.logoutUseCase.execute();
    this._user.set(null);
    this._offline.set(false);
    void this.router.navigate(['/login']);
  }
}
