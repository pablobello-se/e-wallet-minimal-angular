import { Injectable } from '@angular/core';

import { SessionStore } from '../../application/ports/session-store';

const TOKEN_KEY = 'ewallet.token';

/**
 * Token en `sessionStorage`: dura lo que la pestaña y no se comparte entre pestañas.
 * Si el storage no está disponible (modo privado estricto, cookies bloqueadas), la sesión queda en memoria.
 */
@Injectable()
export class BrowserSessionStore extends SessionStore {
  private fallback: string | null = null;

  getToken(): string | null {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return this.fallback;
    }
  }

  setToken(token: string): void {
    this.fallback = token;
    try {
      sessionStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Queda solo en memoria.
    }
  }

  clear(): void {
    this.fallback = null;
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nada que limpiar.
    }
  }
}
