import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { SessionStore } from '../../application/ports/session-store';
import { API_BASE_URL } from './api-base-url';

const LOGIN_PATH = '/auth/login';

/**
 * - Agrega el token a los requests hacia la API (y solo hacia la API).
 * - Ante un 401, limpia la sesión y redirige al login, guardando a dónde iba el usuario.
 *   Excepción: el 401 del propio login significa "credenciales inválidas", no "sesión vencida".
 * El error se propaga igual, para que el adapter lo traduzca a `unauthorized`.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const baseUrl = inject(API_BASE_URL);

  const isApiRequest = req.url.startsWith(baseUrl);
  const isLogin = req.url === `${baseUrl}${LOGIN_PATH}`;
  const token = session.getToken();

  const request =
    isApiRequest && !isLogin && token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(request).pipe(
    catchError((error: unknown) => {
      if (isApiRequest && !isLogin && error instanceof HttpErrorResponse && error.status === 401) {
        session.clear();
        void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      }
      return throwError(() => error);
    }),
  );
};
