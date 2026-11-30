import { TestBed } from '@angular/core/testing';

import { Scheduler } from '../../application/ports/scheduler';
import { FakeAccountsRepository, FakeScheduler, FakeTransactionsRepository } from '../../application/testing/fakes';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { AccountsStore, PENDING_REFRESH_INTERVAL_MS, PENDING_REFRESH_LIMIT_MS } from './accounts.store';

const ars = (minor: number) => money(minor, 'ARS');

const pendingOut: Transaction = {
  id: 'transfer-1-out',
  accountId: 'acc-1',
  type: 'transfer',
  direction: 'out',
  amount: ars(50000000),
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: 'acc-ana',
  transferId: 'transfer-1',
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

describe('AccountsStore', () => {
  let accounts: FakeAccountsRepository;
  let transactions: FakeTransactionsRepository;
  let scheduler: FakeScheduler;
  let store: AccountsStore;

  /** Deja correr las promesas encadenadas (los refrescos automáticos con el reloj falso). */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    accounts = new FakeAccountsRepository();
    transactions = new FakeTransactionsRepository();
    scheduler = new FakeScheduler();
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(85500000) }];

    TestBed.configureTestingModule({
      providers: [
        { provide: ListAccounts, useValue: new ListAccounts(accounts, transactions) },
        { provide: Scheduler, useValue: scheduler },
      ],
    });
    store = TestBed.inject(AccountsStore);
  });

  it('empieza cargando', () => {
    expect(store.status()).toBe('loading');
  });

  it('muestra cada cuenta con su disponible', async () => {
    transactions.pending = [pendingOut];

    await store.load();

    expect(store.status()).toBe('ready');
    expect(store.accounts()[0].balance.available).toEqual(ars(35500000));
  });

  it('sin cuentas, el estado es vacío', async () => {
    accounts.accounts = [];

    await store.load();

    expect(store.status()).toBe('empty');
  });

  it('si la primera carga falla, el estado es error', async () => {
    accounts.error = { kind: 'network' };

    await store.load();

    expect(store.status()).toBe('error');
    expect(store.error()).toEqual({ kind: 'network' });
  });

  it('si falla un refresco, conserva los datos anteriores y expone el error', async () => {
    await store.load();
    accounts.error = { kind: 'network' };

    await store.load();

    expect(store.status()).toBe('ready');
    expect(store.accounts().length).toBe(1);
    expect(store.error()).toEqual({ kind: 'network' });
  });

  it('sin pendientes, no refresca solo', async () => {
    await store.load();
    await settle();

    expect(scheduler.waits).toEqual([]);
  });

  it('mientras haya pendientes, refresca solo hasta que se liquiden', async () => {
    // La primera consulta trae la pendiente; para el primer refresco, ya se liquidó.
    let calls = 0;
    transactions.listPending = () => Promise.resolve(calls++ === 0 ? [pendingOut] : []);

    await store.load();
    await settle();

    expect(scheduler.waits).toEqual([PENDING_REFRESH_INTERVAL_MS]);
    expect(store.accounts()[0].balance.outgoingPending).toEqual(ars(0));
  });

  it('si una pendiente nunca se liquida, deja de refrescar al llegar al límite', async () => {
    transactions.pending = [pendingOut];

    await store.load();
    await settle();

    expect(scheduler.time).toBe(PENDING_REFRESH_LIMIT_MS);
  });

  it('availableOf devuelve el disponible de una cuenta', async () => {
    await store.load();

    expect(store.availableOf('acc-1')).toEqual(ars(85500000));
    expect(store.availableOf('no-existe')).toBe(null);
  });

  describe('addPending', () => {
    it('baja el disponible al instante con la pata que devolvió el POST', async () => {
      await store.load();

      store.addPending([{ id: 'transfer-9-out', accountId: 'acc-1', direction: 'out', amount: ars(5000000) }]);

      expect(store.availableOf('acc-1')).toEqual(ars(80500000));
      expect(store.accounts()[0].balance.outgoingPending).toEqual(ars(5000000));
    });

    it('no duplica una pata que ya estaba', async () => {
      transactions.pending = [pendingOut];
      await store.load();

      store.addPending([{ id: 'transfer-1-out', accountId: 'acc-1', direction: 'out', amount: ars(50000000) }]);

      expect(store.availableOf('acc-1')).toEqual(ars(35500000));
    });

    it('empieza a refrescar solo, para ver cuándo se liquida', async () => {
      await store.load();

      store.addPending([{ id: 'transfer-9-out', accountId: 'acc-1', direction: 'out', amount: ars(5000000) }]);
      await settle();

      expect(scheduler.waits[0]).toBe(PENDING_REFRESH_INTERVAL_MS);
    });
  });
});
