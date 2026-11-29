import { InjectionToken } from '@angular/core';

/** URL base de la API. La API tiene CORS abierto, así que no hace falta proxy. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => 'http://localhost:3000',
});
