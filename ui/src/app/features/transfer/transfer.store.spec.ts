import { TestBed } from '@angular/core/testing';

import { Scheduler } from '../../application/ports/scheduler';
import { TransferSnapshot } from '../../application/ports/transfers-repository';
import {
  CallLog,
  fail,
  FakeAccountDirectory,
  FakeAccountsRepository,
  FakeScheduler,
  FakeTransactionsRepository,
  FakeTransfersRepository,
} from '../../application/testing/fakes';
import { CreateTransaction } from '../../application/use-cases/create-transaction';
import { CreateTransfer } from '../../application/use-cases/create-transfer';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { ListTransactions } from '../../application/use-cases/list-transactions';
import { TrackTransfer } from '../../application/use-cases/track-transfer';
import { UpdateTransactionMetadata } from '../../application/use-cases/update-transaction-metadata';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { TransferDraft } from '../../domain/transfer-policy';
import { AccountsStore } from '../accounts/accounts.store';
import { TransferStore } from './transfer.store';

const ars = (minor: number) => money(minor, 'ARS');

const draft: TransferDraft = {
  from: { accountId: 'acc-1', currency: 'ARS' },
  to: { kind: 'own', accountId: 'acc-2', currency: 'ARS' },
  amount: ars(100000),
  description: '',
};

const leg = (direction: 'in' | 'out', accountId: string): Transaction => ({
  id: `transfer-1-${direction}`,
  accountId,
  type: 'transfer',
  direction,
  amount: ars(100000),
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: direction === 'out' ? 'acc-2' : 'acc-1',
  transferId: 'transfer-1',
  createdAt: new Date('2026-11-29T12:00:00Z'),
});

const accepted: TransferSnapshot = {
  id: 'transfer-1',
  status: 'pending',
  from: leg('out', 'acc-1'),
  to: leg('in', 'acc-2'),
};

describe('TransferStore', () => {
  let log: CallLog;
  let accountsRepo: FakeAccountsRepository;
  let transfers: FakeTransfersRepository;
  let accounts: AccountsStore;
  let store: TransferStore;

  /** @param scheduler el reloj del seguimiento. El falso avanza solo; uno que nunca avanza lo deja "en proceso". */
  const setup = async (scheduler: Scheduler = new FakeScheduler()) => {
    log = new CallLog();
    accountsRepo = new FakeAccountsRepository(log);
    const transactions = new FakeTransactionsRepository(log);
    transfers = new FakeTransfersRepository();
    accountsRepo.accounts = [
      { id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(500000) },
      { id: 'acc-2', name: 'Ahorro', currency: 'ARS', ledger: ars(0) },
    ];

    TestBed.configureTestingModule({
      providers: [
        { provide: ListAccounts, useValue: new ListAccounts(accountsRepo, transactions) },
        { provide: ListTransactions, useValue: new ListTransactions(transactions) },
        { provide: CreateTransaction, useValue: new CreateTransaction(transactions) },
        { provide: UpdateTransactionMetadata, useValue: new UpdateTransactionMetadata(transactions) },
        { provide: CreateTransfer, useValue: new CreateTransfer(transfers, new FakeAccountDirectory()) },
        { provide: TrackTransfer, useValue: new TrackTransfer(transfers, scheduler) },
        { provide: Scheduler, useValue: scheduler },
      ],
    });
    accounts = TestBed.inject(AccountsStore);
    await accounts.load();
    store = TestBed.inject(TransferStore);
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const frozenClock: Scheduler = { wait: () => new Promise(() => {}), now: () => 0 };

  it('aceptada: baja el disponible al instante y pasa a seguirla', async () => {
    await setup(frozenClock);
    transfers.next.resolve(accepted);

    const result = await store.submit(draft);

    expect(result.kind).toBe('accepted');
    expect(store.phase().kind).toBe('tracking');
    expect(accounts.availableOf('acc-1')).toEqual(ars(400000));
  });

  it('cuando se liquida, termina como completada', async () => {
    await setup();
    transfers.statuses = ['pending', 'completed'];
    transfers.next.resolve(accepted);

    await store.submit(draft);
    await settle();

    expect(store.phase()).toEqual(jasmine.objectContaining({ kind: 'finished', status: 'completed' }));
  });

  it('si no se liquida a tiempo, queda "sigue en proceso", sin error', async () => {
    await setup();
    transfers.next.resolve(accepted);

    await store.submit(draft);
    await settle();

    expect(store.phase()).toEqual(jasmine.objectContaining({ kind: 'finished', status: 'gave-up' }));
  });

  it('fondos insuficientes: vuelve al formulario y refresca el disponible', async () => {
    await setup();
    transfers.next.reject(fail({ kind: 'insufficient-funds' }));

    const result = await store.submit(draft);
    await settle();

    expect(result).toEqual({ kind: 'rejected', error: { kind: 'insufficient-funds' } });
    expect(store.phase().kind).toBe('idle');
    expect(log.calls.filter((c) => c === 'accounts').length).toBe(2);
  });

  it('sin respuesta: el resultado es desconocido', async () => {
    await setup();
    transfers.next.reject(fail({ kind: 'network' }));

    await store.submit(draft);

    expect(store.phase().kind).toBe('unknown');
  });

  it('después de un resultado no se puede reenviar', async () => {
    await setup(frozenClock);
    transfers.next.resolve(accepted);
    await store.submit(draft);

    const again = await store.submit(draft);

    expect(again.kind).toBe('busy');
    expect(transfers.created.length).toBe(1);
  });

  it('"Nueva transferencia" arranca de cero y deja de seguir la anterior', async () => {
    await setup(frozenClock);
    transfers.next.resolve(accepted);
    await store.submit(draft);

    store.reset();

    expect(store.phase().kind).toBe('idle');
  });

  it('avisa de un posible duplicado: misma transferencia hace un momento', async () => {
    await setup(frozenClock);
    expect(store.isPossibleDuplicate(draft)).toBe(false);
    transfers.next.resolve(accepted);
    await store.submit(draft);
    store.reset();

    expect(store.isPossibleDuplicate(draft)).toBe(true);
    expect(store.isPossibleDuplicate({ ...draft, amount: ars(100001) })).toBe(false);
  });
});
