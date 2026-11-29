import { mergePending, PendingLeg, pendingLegOf, summarizeBalance } from './balance';
import { CurrencyMismatchError, money } from './money';
import { Transaction } from './transaction';

const ars = (minor: number) => money(minor, 'ARS');

const leg = (
  id: string,
  accountId: string,
  direction: 'in' | 'out',
  minor: number,
): PendingLeg => ({ id, accountId, direction, amount: ars(minor) });

describe('balance', () => {
  describe('pendingLegOf()', () => {
    const transaction = (overrides: Partial<Transaction> = {}): Transaction => ({
      id: 'transfer-1-out',
      accountId: 'acc-1',
      type: 'transfer',
      direction: 'out',
      amount: ars(50000),
      category: 'transfer',
      description: '',
      status: 'pending',
      counterpartAccountId: 'acc-ana',
      transferId: 'transfer-1',
      createdAt: new Date('2026-11-29T12:00:00Z'),
      ...overrides,
    });

    it('arma la pata pendiente de una transferencia pending', () => {
      expect(pendingLegOf(transaction())).toEqual({
        id: 'transfer-1-out',
        accountId: 'acc-1',
        direction: 'out',
        amount: ars(50000),
      });
    });

    it('devuelve null para ingresos, gastos y transferencias ya liquidadas', () => {
      expect(pendingLegOf(transaction({ type: 'expense', direction: null }))).toBe(null);
      expect(pendingLegOf(transaction({ status: 'completed' }))).toBe(null);
      expect(pendingLegOf(transaction({ status: 'failed' }))).toBe(null);
    });
  });

  describe('summarizeBalance()', () => {
    it('sin pendientes, el disponible es igual al saldo', () => {
      expect(summarizeBalance('acc-1', ars(85500000), [])).toEqual({
        ledger: ars(85500000),
        available: ars(85500000),
        outgoingPending: ars(0),
        incomingPending: ars(0),
      });
    });

    it('resta las transferencias salientes pendientes (el caso del doble gasto)', () => {
      // $855.000 de saldo y una transferencia de $500.000 en proceso → disponible $355.000
      const summary = summarizeBalance('acc-1', ars(85500000), [leg('t1-out', 'acc-1', 'out', 50000000)]);

      expect(summary.available).toEqual(ars(35500000));
      expect(summary.outgoingPending).toEqual(ars(50000000));
      expect(summary.ledger).toEqual(ars(85500000));
    });

    it('suma varias salientes pendientes', () => {
      const summary = summarizeBalance('acc-1', ars(100000), [
        leg('t1-out', 'acc-1', 'out', 30000),
        leg('t2-out', 'acc-1', 'out', 20000),
      ]);

      expect(summary.available).toEqual(ars(50000));
      expect(summary.outgoingPending).toEqual(ars(50000));
    });

    it('las entrantes pendientes no suman al disponible: es plata que todavía no llegó', () => {
      const summary = summarizeBalance('acc-1', ars(100000), [leg('t1-in', 'acc-1', 'in', 70000)]);

      expect(summary.available).toEqual(ars(100000));
      expect(summary.incomingPending).toEqual(ars(70000));
    });

    it('ignora las patas de otras cuentas', () => {
      const summary = summarizeBalance('acc-1', ars(100000), [
        leg('t1-out', 'acc-2', 'out', 30000),
        leg('t1-in', 'acc-3', 'in', 30000),
      ]);

      expect(summary.available).toEqual(ars(100000));
      expect(summary.outgoingPending).toEqual(ars(0));
      expect(summary.incomingPending).toEqual(ars(0));
    });

    it('en una transferencia entre cuentas propias, cada cuenta ve solo su pata', () => {
      const legs = [leg('t1-out', 'acc-1', 'out', 30000), leg('t1-in', 'acc-2', 'in', 30000)];

      expect(summarizeBalance('acc-1', ars(100000), legs).available).toEqual(ars(70000));
      expect(summarizeBalance('acc-2', ars(5000), legs).available).toEqual(ars(5000));
      expect(summarizeBalance('acc-2', ars(5000), legs).incomingPending).toEqual(ars(30000));
    });

    it('el disponible puede ser negativo si el saldo ya lo era (algo ocurrido fuera de la app)', () => {
      const summary = summarizeBalance('acc-1', ars(-14500000), []);

      expect(summary.available).toEqual(ars(-14500000));
    });

    it('el disponible puede ser negativo por pendientes que superan el saldo', () => {
      const summary = summarizeBalance('acc-1', ars(10000), [leg('t1-out', 'acc-1', 'out', 30000)]);

      expect(summary.available).toEqual(ars(-20000));
    });

    it('una pata en otra moneda que la cuenta es un error de datos, no se suma en silencio', () => {
      const usdLeg: PendingLeg = { id: 't1-out', accountId: 'acc-1', direction: 'out', amount: money(100, 'USD') };

      expect(() => summarizeBalance('acc-1', ars(100000), [usdLeg])).toThrowError(CurrencyMismatchError);
    });
  });

  describe('mergePending()', () => {
    it('agrega la pata recién creada para que el disponible cambie de inmediato', () => {
      const current = [leg('t1-out', 'acc-1', 'out', 100)];
      const created = leg('t2-out', 'acc-1', 'out', 200);

      expect(mergePending(current, [created])).toEqual([...current, created]);
    });

    it('no duplica una pata que ya estaba (mismo id)', () => {
      const current = [leg('t1-out', 'acc-1', 'out', 100)];

      expect(mergePending(current, [leg('t1-out', 'acc-1', 'out', 100)])).toEqual(current);
    });

    it('no modifica las listas que recibe', () => {
      const current = [leg('t1-out', 'acc-1', 'out', 100)];
      const added = [leg('t2-out', 'acc-1', 'out', 200)];

      mergePending(current, added);

      expect(current.length).toBe(1);
      expect(added.length).toBe(1);
    });
  });
});
