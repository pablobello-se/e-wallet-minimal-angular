import { TestBed } from '@angular/core/testing';

import { Scheduler } from '../../application/ports/scheduler';
import { Page } from '../../application/ports/transactions-repository';
import {
  Deferred,
  fail,
  FakeAccountsRepository,
  FakeScheduler,
  FakeTransactionsRepository,
} from '../../application/testing/fakes';
import { CreateTransaction } from '../../application/use-cases/create-transaction';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { ListTransactions } from '../../application/use-cases/list-transactions';
import { UpdateTransactionMetadata } from '../../application/use-cases/update-transaction-metadata';
import { OperationFailed } from '../../application/ports/operation-failed';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { AccountsStore } from '../accounts/accounts.store';
import { DEFAULT_FILTERS } from './transaction-filters';
import { TransactionsStore } from './transactions.store';

const ars = (minor: number) => money(minor, 'ARS');

const expense: Transaction = {
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: ars(100000),
  category: 'groceries',
  description: 'Super',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

const pageOf = (items: Transaction[], total = items.length, page = 1): Page<Transaction> => ({
  items,
  page,
  pageSize: 10,
  total,
});

describe('TransactionsStore', () => {
  let accounts: FakeAccountsRepository;
  let transactions: FakeTransactionsRepository;
  let store: TransactionsStore;

  beforeEach(async () => {
    accounts = new FakeAccountsRepository();
    transactions = new FakeTransactionsRepository();
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(150000) }];

    TestBed.configureTestingModule({
      providers: [
        { provide: ListAccounts, useValue: new ListAccounts(accounts, transactions) },
        { provide: ListTransactions, useValue: new ListTransactions(transactions) },
        { provide: CreateTransaction, useValue: new CreateTransaction(transactions) },
        { provide: UpdateTransactionMetadata, useValue: new UpdateTransactionMetadata(transactions) },
        { provide: Scheduler, useValue: new FakeScheduler() },
      ],
    });
    await TestBed.inject(AccountsStore).load();
    store = TestBed.inject(TransactionsStore);
  });

  it('empieza cargando', () => {
    expect(store.status()).toBe('loading');
  });

  it('pide a la API la página con los filtros', async () => {
    await store.load({ ...DEFAULT_FILTERS, type: 'expense', page: 2 });

    expect(transactions.lastQuery).toEqual({ type: 'expense', page: 2, pageSize: 10 });
  });

  it('arma las filas con el nombre de la cuenta', async () => {
    transactions.page = pageOf([expense], 31);

    await store.load(DEFAULT_FILTERS);

    expect(store.status()).toBe('ready');
    expect(store.rows()[0].accountName).toBe('Cuenta Pesos');
    expect(store.total()).toBe(31);
  });

  it('sin movimientos y sin filtros: vacío', async () => {
    await store.load(DEFAULT_FILTERS);

    expect(store.status()).toBe('empty');
  });

  it('sin movimientos con filtros: sin resultados', async () => {
    await store.load({ ...DEFAULT_FILTERS, search: 'nada' });

    expect(store.status()).toBe('no-results');
  });

  it('una página vacía con movimientos en otras: fuera de rango', async () => {
    transactions.page = pageOf([], 12, 9);

    await store.load({ ...DEFAULT_FILTERS, page: 9 });

    expect(store.status()).toBe('out-of-range');
  });

  it('si falla, el estado es error', async () => {
    transactions.list = () => Promise.reject(new OperationFailed({ kind: 'network' }));

    await store.load(DEFAULT_FILTERS);

    expect(store.status()).toBe('error');
    expect(store.error()).toEqual({ kind: 'network' });
  });

  it('retry repite la última consulta', async () => {
    transactions.list = () => Promise.reject(new OperationFailed({ kind: 'network' }));
    await store.load({ ...DEFAULT_FILTERS, status: 'pending' });

    transactions.list = FakeTransactionsRepository.prototype.list;
    await store.retry();

    expect(store.status()).toBe('no-results');
    expect(transactions.lastQuery?.status).toBe('pending');
  });

  it('mientras carga otros filtros, sigue mostrando la página anterior', async () => {
    transactions.page = pageOf([expense]);
    await store.load(DEFAULT_FILTERS);

    const next = new Deferred<Page<Transaction>>();
    transactions.list = () => next.promise;
    void store.load({ ...DEFAULT_FILTERS, type: 'income' });

    expect(store.status()).toBe('ready');
    expect(store.refreshing()).toBe(true);
  });

  it('descarta la respuesta de una consulta vieja', async () => {
    const slow = new Deferred<Page<Transaction>>();
    const fast = new Deferred<Page<Transaction>>();
    const pending = [slow, fast];
    transactions.list = () => pending.shift()!.promise;

    const first = store.load(DEFAULT_FILTERS);
    const second = store.load({ ...DEFAULT_FILTERS, search: 'super' });
    fast.resolve(pageOf([expense]));
    await second;
    slow.resolve(pageOf([]));
    await first;

    expect(store.rows().length).toBe(1);
  });

  describe('create', () => {
    const newExpense = (minor: number) => ({
      accountId: 'acc-1',
      type: 'expense' as const,
      amount: ars(minor),
      category: 'groceries' as const,
      description: '',
    });

    it('valida el gasto contra el disponible de la cuenta', async () => {
      const result = await store.create(newExpense(150001));

      expect(result.kind).toBe('invalid');
      expect(transactions.created).toEqual([]);
    });

    it('si se registró, refresca los movimientos', async () => {
      await store.load({ ...DEFAULT_FILTERS, type: 'expense' });
      const list = spyOn(transactions, 'list').and.callThrough();
      transactions.next = new Deferred<Transaction>();
      transactions.next.resolve(expense);

      const result = await store.create(newExpense(150000));
      await new Promise((resolve) => setTimeout(resolve));

      expect(result.kind).toBe('accepted');
      expect(list).toHaveBeenCalledWith(jasmine.objectContaining({ type: 'expense' }));
    });
  });

  describe('updateMetadata (optimista)', () => {
    const edited: Transaction = { ...expense, category: 'health', description: 'Farmacia' };

    beforeEach(async () => {
      transactions.page = pageOf([expense]);
      await store.load(DEFAULT_FILTERS);
      transactions.next = new Deferred<Transaction>();
    });

    it('muestra el cambio al instante, antes de que responda la API', () => {
      void store.updateMetadata('txn-1', { category: 'health', description: 'Farmacia' });

      expect(store.rows()[0].title).toBe('Farmacia');
      expect(store.rows()[0].category).toBe('Salud');
      expect(transactions.updated).toEqual([{ id: 'txn-1', changes: { category: 'health', description: 'Farmacia' } }]);
    });

    it('si se guardó, queda la versión de la API', async () => {
      const saving = store.updateMetadata('txn-1', { description: 'Farmacia' });
      transactions.next!.resolve({ ...edited, description: 'Farmacia (API)' });

      expect((await saving).kind).toBe('saved');
      expect(store.rows()[0].title).toBe('Farmacia (API)');
    });

    it('si falla, restaura el valor anterior', async () => {
      const saving = store.updateMetadata('txn-1', { description: 'Farmacia' });
      transactions.next!.reject(fail({ kind: 'network' }));

      expect(await saving).toEqual({ kind: 'failed', error: { kind: 'network' } });
      expect(store.rows()[0].title).toBe('Super');
    });

    it('si viola una regla, no cambia nada ni llama a la API', async () => {
      const result = await store.updateMetadata('txn-1', { category: 'salary' });

      expect(result.kind).toBe('invalid');
      expect(store.rows()[0].category).toBe('Supermercado');
      expect(transactions.updated).toEqual([]);
    });

    it('si la lista se recargó mientras tanto, el rollback no pisa los datos nuevos', async () => {
      const saving = store.updateMetadata('txn-1', { description: 'Farmacia' });
      transactions.page = pageOf([{ ...expense, description: 'Recargado' }]);
      await store.load(DEFAULT_FILTERS);
      transactions.next!.reject(fail({ kind: 'network' }));
      await saving;

      expect(store.rows()[0].title).toBe('Recargado');
    });
  });

  it('cuando una transferencia que muestra como en proceso se liquida, recarga la página', async () => {
    const pendingOut: Transaction = {
      ...expense,
      id: 'transfer-1-out',
      type: 'transfer',
      direction: 'out',
      category: 'transfer',
      status: 'pending',
      counterpartAccountId: 'acc-ana',
      transferId: 'transfer-1',
    };
    transactions.pending = [pendingOut];
    await TestBed.inject(AccountsStore).load();
    transactions.page = pageOf([pendingOut]);
    await store.load(DEFAULT_FILTERS);
    TestBed.tick();

    // Se liquidó: el próximo refresco de cuentas ya no la trae como pendiente.
    transactions.pending = [];
    transactions.page = pageOf([{ ...pendingOut, status: 'completed' }]);
    await TestBed.inject(AccountsStore).load();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));

    expect(store.rows()[0].statusLabel).toBe(null);
  });
});
