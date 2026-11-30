import { Account } from '../../domain/account';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { toRow } from './transaction-row';

const ars = (minor: number) => money(minor, 'ARS');
/** Intl separa el símbolo del número con un espacio duro. */
const NBSP = ' ';

const pesos: Account = { id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(0) };
const ahorro: Account = { id: 'acc-2', name: 'Ahorro', currency: 'ARS', ledger: ars(0) };
const accounts = new Map([pesos, ahorro].map((a) => [a.id, a]));

const base: Transaction = {
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: ars(1250050),
  category: 'groceries',
  description: 'Super del mes',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

const transferLeg = (direction: 'in' | 'out', accountId: string, counterpart: string): Transaction => ({
  ...base,
  id: `transfer-1-${direction}`,
  accountId,
  type: 'transfer',
  direction,
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: counterpart,
  transferId: 'transfer-1',
});

describe('toRow', () => {
  it('un gasto resta, y se titula con su descripción', () => {
    const row = toRow(base, accounts);

    expect(row.title).toBe('Super del mes');
    expect(row.kind).toBe('Gasto');
    expect(row.category).toBe('Supermercado');
    expect(row.accountName).toBe('Cuenta Pesos');
    expect(row.credit).toBe(false);
    expect(row.amount).toBe(`−$${NBSP}12.500,50`);
    expect(row.editable).toBe(true);
  });

  it('un ingreso suma', () => {
    const row = toRow({ ...base, type: 'income', category: 'salary' }, accounts);

    expect(row.kind).toBe('Ingreso');
    expect(row.credit).toBe(true);
    expect(row.amount).toBe(`+$${NBSP}12.500,50`);
  });

  it('sin descripción, se titula con la categoría', () => {
    expect(toRow({ ...base, description: '' }, accounts).title).toBe('Supermercado');
  });

  it('un movimiento completado no lleva etiqueta de estado', () => {
    expect(toRow(base, accounts).statusLabel).toBe(null);
  });

  it('el estado pendiente o fallido se dice con texto, no solo con color', () => {
    expect(toRow({ ...base, status: 'pending' }, accounts).statusLabel).toBe('En proceso');
    expect(toRow({ ...base, status: 'failed' }, accounts).statusLabel).toBe('Falló');
  });

  describe('transferencias', () => {
    it('entre cuentas propias: "Entre tus cuentas", con la otra cuenta por nombre', () => {
      const out = toRow(transferLeg('out', 'acc-1', 'acc-2'), accounts);
      const inLeg = toRow(transferLeg('in', 'acc-2', 'acc-1'), accounts);

      expect(out.kind).toBe('Entre tus cuentas');
      expect(out.counterpart).toBe('Hacia Ahorro');
      expect(out.credit).toBe(false);
      expect(inLeg.kind).toBe('Entre tus cuentas');
      expect(inLeg.counterpart).toBe('Desde Cuenta Pesos');
      expect(inLeg.credit).toBe(true);
    });

    it('con otra persona: enviada o recibida, con el id de la otra cuenta', () => {
      const sent = toRow(transferLeg('out', 'acc-1', 'acc-ana'), accounts);
      const received = toRow(transferLeg('in', 'acc-1', 'acc-ana'), accounts);

      expect(sent.kind).toBe('Enviada');
      expect(sent.counterpart).toBe('Para acc-ana');
      expect(received.kind).toBe('Recibida');
      expect(received.counterpart).toBe('De acc-ana');
    });

    it('sin descripción, se titula con el tipo de transferencia', () => {
      expect(toRow(transferLeg('out', 'acc-1', 'acc-ana'), accounts).title).toBe('Transferencia enviada');
    });

    it('no son editables', () => {
      expect(toRow(transferLeg('out', 'acc-1', 'acc-ana'), accounts).editable).toBe(false);
    });
  });

  it('si la cuenta no está cargada, muestra su id', () => {
    expect(toRow(base, new Map()).accountName).toBe('acc-1');
  });
});
