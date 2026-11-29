import { money } from '../../domain/money';
import { AccountDto, TransactionDto, TransferDto } from './dtos';
import {
  MappingError,
  toAccount,
  toApiNewTransaction,
  toApiNewTransfer,
  toPendingLeg,
  toTransaction,
  toTransferSnapshot,
} from './mappers';

const accountDto = (overrides: Partial<AccountDto> = {}): AccountDto => ({
  id: 'acc-1',
  userId: 'user-1',
  name: 'Cuenta Pesos',
  currency: 'ARS',
  createdAt: '2026-01-01T00:00:00.000Z',
  balance: 855000,
  ...overrides,
});

const transactionDto = (overrides: Partial<TransactionDto> = {}): TransactionDto => ({
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: 1234.56,
  currency: 'ARS',
  category: 'groceries',
  description: 'Supermercado',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: '2026-11-28T12:00:00.000Z',
  ...overrides,
});

const outLegDto = transactionDto({
  id: 'transfer-1-out',
  type: 'transfer',
  direction: 'out',
  amount: 500,
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: 'acc-ana',
  transferId: 'transfer-1',
});

describe('mappers', () => {
  describe('toAccount()', () => {
    it('convierte el balance decimal a Money en la moneda de la cuenta', () => {
      expect(toAccount(accountDto())).toEqual({
        id: 'acc-1',
        name: 'Cuenta Pesos',
        currency: 'ARS',
        ledger: money(85500000, 'ARS'),
      });
    });

    it('rechaza una moneda desconocida en lugar de adivinar', () => {
      expect(() => toAccount(accountDto({ currency: 'BRL' }))).toThrowError(MappingError);
    });
  });

  describe('toTransaction()', () => {
    it('convierte amount, fecha y campos opcionales', () => {
      expect(toTransaction(transactionDto())).toEqual({
        id: 'txn-1',
        accountId: 'acc-1',
        type: 'expense',
        direction: null,
        amount: money(123456, 'ARS'),
        category: 'groceries',
        description: 'Supermercado',
        status: 'completed',
        counterpartAccountId: null,
        transferId: null,
        createdAt: new Date('2026-11-28T12:00:00.000Z'),
      });
    });

    it('una descripción nula pasa a vacía y una categoría nula pasa a "other" (lo que la API asigna por defecto)', () => {
      const t = toTransaction(transactionDto({ description: null, category: null }));

      expect(t.description).toBe('');
      expect(t.category).toBe('other');
    });

    it('convierte una pata de transferencia', () => {
      const t = toTransaction(outLegDto);

      expect(t.type).toBe('transfer');
      expect(t.direction).toBe('out');
      expect(t.status).toBe('pending');
      expect(t.transferId).toBe('transfer-1');
      expect(t.counterpartAccountId).toBe('acc-ana');
    });

    it('rechaza valores desconocidos', () => {
      expect(() => toTransaction(transactionDto({ type: 'refund' }))).toThrowError(MappingError);
      expect(() => toTransaction(transactionDto({ status: 'reversed' }))).toThrowError(MappingError);
      expect(() => toTransaction(transactionDto({ category: 'crypto' }))).toThrowError(MappingError);
      expect(() => toTransaction(transactionDto({ currency: 'BRL' }))).toThrowError(MappingError);
      expect(() => toTransaction(transactionDto({ direction: 'sideways' }))).toThrowError(MappingError);
      expect(() => toTransaction(transactionDto({ createdAt: 'ayer' }))).toThrowError(MappingError);
    });
  });

  describe('toPendingLeg()', () => {
    it('arma la pata pendiente que usa summarizeBalance', () => {
      expect(toPendingLeg(toTransaction(outLegDto))).toEqual({
        id: 'transfer-1-out',
        accountId: 'acc-1',
        direction: 'out',
        amount: money(50000, 'ARS'),
      });
    });

    it('devuelve null si no es una pata de transferencia pendiente', () => {
      expect(toPendingLeg(toTransaction(transactionDto()))).toBe(null);
      expect(toPendingLeg(toTransaction({ ...outLegDto, status: 'completed' }))).toBe(null);
    });
  });

  describe('toTransferSnapshot()', () => {
    it('convierte las patas presentes y deja null las que la API no muestra', () => {
      const dto: TransferDto = { id: 'transfer-1', status: 'pending', from: outLegDto, to: null };

      const snapshot = toTransferSnapshot(dto);

      expect(snapshot.id).toBe('transfer-1');
      expect(snapshot.status).toBe('pending');
      expect(snapshot.from?.id).toBe('transfer-1-out');
      expect(snapshot.to).toBe(null);
    });
  });

  describe('hacia la API', () => {
    it('toApiNewTransaction convierte Money al amount decimal', () => {
      expect(
        toApiNewTransaction({
          accountId: 'acc-1',
          type: 'expense',
          amount: money(123456, 'ARS'),
          category: 'groceries',
          description: 'Super',
        }),
      ).toEqual({ accountId: 'acc-1', type: 'expense', amount: 1234.56, category: 'groceries', description: 'Super' });
    });

    it('toApiNewTransfer convierte Money al amount decimal', () => {
      expect(
        toApiNewTransfer({ fromAccountId: 'a', toAccountId: 'b', amount: money(1, 'ARS'), description: '' }),
      ).toEqual({ fromAccountId: 'a', toAccountId: 'b', amount: 0.01, description: '' });
    });
  });
});
