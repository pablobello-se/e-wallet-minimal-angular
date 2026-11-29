import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthStore } from './auth.store';

/** Rutas privadas: sin sesión, al login, recordando a dónde iba el usuario. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);

  await auth.ensureRestored();
  return auth.isSignedIn() ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** El login: con sesión, no tiene sentido mostrarlo. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const router = inject(Router);

  await auth.ensureRestored();
  return auth.isSignedIn() ? router.createUrlTree(['/']) : true;
};
