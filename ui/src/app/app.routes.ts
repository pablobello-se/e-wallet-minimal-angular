import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './features/auth/auth.guards';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Iniciar sesión · e-wallet',
    loadComponent: () => import('./features/auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./features/shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        title: 'Cuentas · e-wallet',
        loadComponent: () => import('./features/shell/home-placeholder').then((m) => m.HomePlaceholder),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
