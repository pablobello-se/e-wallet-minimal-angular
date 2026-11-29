/**
 * Dónde se guarda el token. Hoy `sessionStorage`; cambiarlo a cookie o a memoria solo toca el adapter.
 * Es sincrónico, a diferencia de los demás ports: el interceptor necesita el token en el momento de
 * armar cada request, y los tres almacenamientos posibles son sincrónicos.
 */
export abstract class SessionStore {
  abstract getToken(): string | null;
  abstract setToken(token: string): void;
  abstract clear(): void;
}
