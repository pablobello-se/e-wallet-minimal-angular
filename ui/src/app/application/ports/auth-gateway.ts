export interface User {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export interface Session {
  readonly token: string;
  readonly user: User;
}

/**
 * Autenticación.
 * Los ports son clases abstractas, no interfaces, para poder usarlos como token de inyección de Angular
 * sin que `application/` importe Angular.
 */
export abstract class AuthGateway {
  /** Rechaza con `unauthorized` si las credenciales son inválidas. */
  abstract login(email: string, password: string): Promise<Session>;
  /** Valida la sesión actual (`GET /auth/me`). Rechaza con `unauthorized` si no es válida. */
  abstract currentUser(): Promise<User>;
}
