import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { Deferred, fail, FakeTransactionsRepository } from '../testing/fakes';
import { CreateTransaction } from './create-transaction';
import { ListTransactions } from './list-transactions';
import { UpdateTransactionMetadata } from './update-transaction-metadata';

const ars = (minor: number) => money(minor, 'ARS');

const expense: Transaction = {
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: ars(10000),
  category: 'groceries',
  description: 'Super',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

const newExpense = {
  accountId: 'acc-1',
  type: 'expense' as const,
  amount: ars(10000),
  category: 'groceries' as const,
  description: 'Super',
};

describe('casos de uso de movimientos', () => {
  let repo: FakeTransactionsRepository;

  beforeEach(() => {
    repo = new FakeTransactionsRepository();
    repo.next = new Deferred<Transaction>();
  });

  describe('ListTransactions', () => {
    it('pasa la consulta al repositorio', async () => {
      const query = { accountId: 'acc-1', page: 2, pageSize: 10 };

      const result = await new ListTransactions(repo).execute(query);

      expect(repo.lastQuery).toEqual(query);
      expect(result.ok).toBe(true);
    });
  });

  describe('CreateTransaction', () => {
    it('un gasto que supera el disponible no se envía', async () => {
      const result = await new CreateTransaction(repo).execute(newExpense, ars(5000));

      expect(result.kind).toBe('invalid');
      expect(repo.created.length).toBe(0);
    });

    it('single-flight: dos envíos seguidos generan un solo POST', async () => {
      const useCase = new CreateTransaction(repo);

      const first = useCase.execute(newExpense, ars(100000));
      expect(await useCase.execute(newExpense, ars(100000))).toEqual({ kind: 'busy' });

      repo.next!.resolve(expense);
      expect(await first).toEqual({ kind: 'accepted', value: expense });
      expect(repo.created.length).toBe(1);
    });

    it('un error de red es un resultado desconocido', async () => {
      const result = new CreateTransaction(repo).execute(newExpense, ars(100000));
      repo.next!.reject(fail({ kind: 'network' }));

      expect(await result).toEqual({ kind: 'unknown' });
    });
  });

  describe('UpdateTransactionMetadata', () => {
    it('no permite editar una transferencia: no manda el PATCH', async () => {
      const transfer: Transaction = { ...expense, type: 'transfer', direction: 'out', category: 'transfer' };

      const result = await new UpdateTransactionMetadata(repo).execute(transfer, { description: 'x' });

      expect(result).toEqual({ kind: 'invalid', violations: [{ code: 'not-editable' }] });
      expect(repo.updated.length).toBe(0);
    });

    it('guarda categoría y descripción', async () => {
      const updated = { ...expense, category: 'health' as const };
      const result = new UpdateTransactionMetadata(repo).execute(expense, { category: 'health' });
      repo.next!.resolve(updated);

      expect(await result).toEqual({ kind: 'saved', transaction: updated });
      expect(repo.updated).toEqual([{ id: 'txn-1', changes: { category: 'health' } }]);
    });

    it('si el PATCH falla, informa el error (el store restaura el valor anterior)', async () => {
      const result = new UpdateTransactionMetadata(repo).execute(expense, { category: 'health' });
      repo.next!.reject(fail({ kind: 'network' }));

      expect(await result).toEqual({ kind: 'failed', error: { kind: 'network' } });
    });
  });
});
