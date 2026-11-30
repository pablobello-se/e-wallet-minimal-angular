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
        loadComponent: () => import('./features/accounts/accounts-page').then((m) => m.AccountsPage),
      },
      {
        path: 'movimientos',
        title: 'Movimientos · e-wallet',
        loadComponent: () => import('./features/transactions/transactions-page').then((m) => m.TransactionsPage),
      },
      {
        path: 'transferir',
        title: 'Transferir · e-wallet',
        loadComponent: () => import('./features/transfer/transfer-page').then((m) => m.TransferPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
