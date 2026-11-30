/**
 * Adapters falsos para testear los casos de uso sin HTTP, sin Angular y sin timers reales.
 * Implementan los mismos ports que los adapters de `infrastructure/`: el caso de uso no nota la diferencia.
 */

import { Account } from '../../domain/account';
import { DomainError } from '../../domain/errors';
import { Currency } from '../../domain/money';
import { MetadataChanges, Transaction } from '../../domain/transaction';
import { AccountDirectory } from '../ports/account-directory';
import { AccountsRepository } from '../ports/accounts-repository';
import { AuthGateway, Session, User } from '../ports/auth-gateway';
import { OperationFailed } from '../ports/operation-failed';
import { Scheduler } from '../ports/scheduler';
import { SessionStore } from '../ports/session-store';
import { NewTransaction, Page, TransactionQuery, TransactionsRepository } from '../ports/transactions-repository';
import { NewTransfer, TransferSnapshot, TransfersRepository } from '../ports/transfers-repository';

/** Registro compartido del orden de las llamadas, para verificar el orden de las consultas. */
export class CallLog {
  readonly calls: string[] = [];
  record(name: string): void {
    this.calls.push(name);
  }
}

/** Una promesa que el test resuelve o rechaza cuando quiere: simula un request "en vuelo". */
export class Deferred<T> {
  resolve!: (value: T) => void;
  reject!: (reason: unknown) => void;
  readonly promise = new Promise<T>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });

  constructor() {
    // Un test puede rechazarla antes de que alguien la espere: sin esto, el navegador lo reporta como
    // rechazo no manejado. Quien la espera después recibe el rechazo igual.
    this.promise.catch(() => undefined);
  }
}

export const fail = (error: DomainError) => new OperationFailed(error);

/** Reloj falso: `wait` no espera, avanza el tiempo. */
export class FakeScheduler extends Scheduler {
  time = 0;
  readonly waits: number[] = [];

  wait(ms: number): Promise<void> {
    this.waits.push(ms);
    this.time += ms;
    return Promise.resolve();
  }

  now(): number {
    return this.time;
  }
}

export class FakeSessionStore extends SessionStore {
  token: string | null = null;
  getToken() {
    return this.token;
  }
  setToken(token: string) {
    this.token = token;
  }
  clear() {
    this.token = null;
  }
}

export class FakeAuthGateway extends AuthGateway {
  loginResult: () => Promise<Session> = () => Promise.reject(fail({ kind: 'unauthorized' }));
  currentUserResult: () => Promise<User> = () => Promise.reject(fail({ kind: 'unauthorized' }));
  currentUserCalls = 0;

  login(): Promise<Session> {
    return this.loginResult();
  }
  currentUser(): Promise<User> {
    this.currentUserCalls++;
    return this.currentUserResult();
  }
}

export class FakeAccountsRepository extends AccountsRepository {
  accounts: Account[] = [];
  error: DomainError | null = null;

  constructor(private readonly log = new CallLog()) {
    super();
  }

  list(): Promise<Account[]> {
    this.log.record('accounts');
    return this.error ? Promise.reject(fail(this.error)) : Promise.resolve(this.accounts);
  }
}

export class FakeTransactionsRepository extends TransactionsRepository {
  pending: Transaction[] = [];
  page: Page<Transaction> = { items: [], page: 1, pageSize: 10, total: 0 };
  readonly created: NewTransaction[] = [];
  readonly updated: { id: string; changes: MetadataChanges }[] = [];
  /** Si está definido, `create` y `updateMetadata` esperan esta promesa (request en vuelo). */
  next: Deferred<Transaction> | null = null;
  lastQuery: TransactionQuery | null = null;

  constructor(private readonly log = new CallLog()) {
    super();
  }

  list(query: TransactionQuery): Promise<Page<Transaction>> {
    this.lastQuery = query;
    return Promise.resolve(this.page);
  }
  listPending(): Promise<Transaction[]> {
    this.log.record('pending');
    return Promise.resolve(this.pending);
  }
  create(input: NewTransaction): Promise<Transaction> {
    this.created.push(input);
    return this.next!.promise;
  }
  updateMetadata(id: string, changes: MetadataChanges): Promise<Transaction> {
    this.updated.push({ id, changes });
    return this.next!.promise;
  }
}

export class FakeTransfersRepository extends TransfersRepository {
  readonly created: NewTransfer[] = [];
  /** Respuesta del `POST`: el test la resuelve cuando quiere. */
  next = new Deferred<TransferSnapshot>();
  /** Respuestas sucesivas de `GET /transfers/:id`: un estado o un error. */
  statuses: (TransferSnapshot['status'] | DomainError)[] = [];
  getCalls = 0;

  create(input: NewTransfer): Promise<TransferSnapshot> {
    this.created.push(input);
    return this.next.promise;
  }

  get(id: string): Promise<TransferSnapshot> {
    this.getCalls++;
    const next = this.statuses.shift() ?? 'pending';
    if (typeof next !== 'string') return Promise.reject(fail(next));
    return Promise.resolve({ id, status: next, from: null, to: null });
  }
}

export class FakeAccountDirectory extends AccountDirectory {
  currencies = new Map<string, Currency>();
  currencyOf(accountId: string): Promise<Currency | null> {
    return Promise.resolve(this.currencies.get(accountId) ?? null);
  }
}
