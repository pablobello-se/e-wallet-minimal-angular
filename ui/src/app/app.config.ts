import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';

import { AccountDirectory } from './application/ports/account-directory';
import { AccountsRepository } from './application/ports/accounts-repository';
import { AuthGateway } from './application/ports/auth-gateway';
import { Scheduler } from './application/ports/scheduler';
import { SessionStore } from './application/ports/session-store';
import { TransactionsRepository } from './application/ports/transactions-repository';
import { TransfersRepository } from './application/ports/transfers-repository';
import {
  CreateTransaction,
  CreateTransfer,
  ListAccounts,
  ListTransactions,
  Login,
  Logout,
  RestoreSession,
  TrackTransfer,
  UpdateTransactionMetadata,
} from './application/use-cases';
import { routes } from './app.routes';
import { UnavailableAccountDirectory } from './infrastructure/directory/unavailable-account-directory';
import { authInterceptor } from './infrastructure/http/auth.interceptor';
import { HttpAccountsRepository } from './infrastructure/http/http-accounts.repository';
import { HttpAuthGateway } from './infrastructure/http/http-auth.gateway';
import { HttpTransactionsRepository } from './infrastructure/http/http-transactions.repository';
import { HttpTransfersRepository } from './infrastructure/http/http-transfers.repository';
import { BrowserScheduler } from './infrastructure/scheduler/browser-scheduler';
import { BrowserSessionStore } from './infrastructure/session/browser-session.store';

/**
 * Composition root: el único lugar donde se decide qué adapter implementa cada port.
 * Cambiar de backend, de storage o de reloj es cambiar una línea acá.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),

    // Ports de salida → adapters
    { provide: AuthGateway, useClass: HttpAuthGateway },
    { provide: AccountsRepository, useClass: HttpAccountsRepository },
    { provide: TransactionsRepository, useClass: HttpTransactionsRepository },
    { provide: TransfersRepository, useClass: HttpTransfersRepository },
    { provide: SessionStore, useClass: BrowserSessionStore },
    { provide: Scheduler, useClass: BrowserScheduler },
    { provide: AccountDirectory, useClass: UnavailableAccountDirectory },

    // Casos de uso: TypeScript puro, sin @Injectable. Se construyen con los ports que necesitan.
    // Son singletons: el single-flight de CreateTransfer y CreateTransaction vale para toda la app.
    { provide: Login, useFactory: (a: AuthGateway, s: SessionStore) => new Login(a, s), deps: [AuthGateway, SessionStore] },
    { provide: Logout, useFactory: (s: SessionStore) => new Logout(s), deps: [SessionStore] },
    {
      provide: RestoreSession,
      useFactory: (a: AuthGateway, s: SessionStore) => new RestoreSession(a, s),
      deps: [AuthGateway, SessionStore],
    },
    {
      provide: ListAccounts,
      useFactory: (a: AccountsRepository, t: TransactionsRepository) => new ListAccounts(a, t),
      deps: [AccountsRepository, TransactionsRepository],
    },
    {
      provide: ListTransactions,
      useFactory: (t: TransactionsRepository) => new ListTransactions(t),
      deps: [TransactionsRepository],
    },
    {
      provide: CreateTransaction,
      useFactory: (t: TransactionsRepository) => new CreateTransaction(t),
      deps: [TransactionsRepository],
    },
    {
      provide: UpdateTransactionMetadata,
      useFactory: (t: TransactionsRepository) => new UpdateTransactionMetadata(t),
      deps: [TransactionsRepository],
    },
    {
      provide: CreateTransfer,
      useFactory: (t: TransfersRepository, d: AccountDirectory) => new CreateTransfer(t, d),
      deps: [TransfersRepository, AccountDirectory],
    },
    {
      provide: TrackTransfer,
      useFactory: (t: TransfersRepository, s: Scheduler) => new TrackTransfer(t, s),
      deps: [TransfersRepository, Scheduler],
    },
  ],
};
