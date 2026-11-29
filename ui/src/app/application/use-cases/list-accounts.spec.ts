import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { CallLog, FakeAccountsRepository, FakeTransactionsRepository } from '../testing/fakes';
import { ListAccounts } from './list-accounts';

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

describe('ListAccounts', () => {
  let log: CallLog;
  let accounts: FakeAccountsRepository;
  let transactions: FakeTransactionsRepository;
  let useCase: ListAccounts;

  beforeEach(() => {
    log = new CallLog();
    accounts = new FakeAccountsRepository(log);
    transactions = new FakeTransactionsRepository(log);
    useCase = new ListAccounts(accounts, transactions);
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(85500000) }];
  });

  it('consulta primero las pendientes y después los saldos (el error, si lo hay, subestima el disponible)', async () => {
    await useCase.execute();

    expect(log.calls).toEqual(['pending', 'accounts']);
  });

  it('devuelve cada cuenta con su disponible', async () => {
    transactions.pending = [pendingOut];

    const result = await useCase.execute();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.accounts[0].balance.available).toEqual(ars(35500000));
    expect(result.value.accounts[0].balance.outgoingPending).toEqual(ars(50000000));
    expect(result.value.pendingLegs.length).toBe(1);
  });

  it('un error llega como error de dominio', async () => {
    accounts.error = { kind: 'network' };

    expect(await useCase.execute()).toEqual({ ok: false, error: { kind: 'network' } });
  });
});
