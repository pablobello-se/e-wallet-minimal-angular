/**
 * Traducción entre el formato de la API (DTOs) y el modelo de dominio.
 * Es el único lugar donde se convierte el `amount` decimal a `Money` y viceversa.
 *
 * Ante un valor desconocido (una moneda, un tipo o un estado que el dominio no contempla) se lanza
 * `MappingError` en lugar de adivinar: con dinero es preferible fallar a mostrar un dato mal interpretado.
 * El adapter lo traduce a un error `unexpected`.
 */

import { Account } from '../../domain/account';
import { PendingLeg } from '../../domain/balance';
import { Currency, fromApiAmount, isCurrency, toApiAmount } from '../../domain/money';
import {
  Category,
  isCategory,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '../../domain/transaction';
import { NewTransaction } from '../../application/ports/transactions-repository';
import { NewTransfer, TransferSnapshot } from '../../application/ports/transfers-repository';
import { AccountDto, TransactionDto, TransferDto } from './dtos';

export class MappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MappingError';
  }
}

const TRANSACTION_TYPES: readonly string[] = ['income', 'expense', 'transfer'] satisfies TransactionType[];
const STATUSES: readonly string[] = ['pending', 'completed', 'failed'] satisfies TransactionStatus[];

function currency(value: string, context: string): Currency {
  if (!isCurrency(value)) throw new MappingError(`Moneda desconocida en ${context}: ${value}`);
  return value;
}

function date(value: string, context: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new MappingError(`Fecha inválida en ${context}: ${value}`);
  return parsed;
}

// ---------------------------------------------------------------------------
// API → dominio
// ---------------------------------------------------------------------------

export function toAccount(dto: AccountDto): Account {
  const cur = currency(dto.currency, `cuenta ${dto.id}`);
  return { id: dto.id, name: dto.name, currency: cur, ledger: fromApiAmount(dto.balance, cur) };
}

export function toTransaction(dto: TransactionDto): Transaction {
  const context = `movimiento ${dto.id}`;

  if (!TRANSACTION_TYPES.includes(dto.type)) throw new MappingError(`Tipo desconocido en ${context}: ${dto.type}`);
  if (!STATUSES.includes(dto.status)) throw new MappingError(`Estado desconocido en ${context}: ${dto.status}`);
  if (dto.direction !== null && dto.direction !== 'in' && dto.direction !== 'out') {
    throw new MappingError(`Dirección desconocida en ${context}: ${dto.direction}`);
  }

  // La API asigna "other" cuando no se manda categoría.
  const rawCategory = dto.category ?? 'other';
  if (!isCategory(rawCategory)) throw new MappingError(`Categoría desconocida en ${context}: ${dto.category}`);
  const category: Category = rawCategory;

  const cur = currency(dto.currency, context);
  return {
    id: dto.id,
    accountId: dto.accountId,
    type: dto.type as TransactionType,
    direction: dto.direction,
    amount: fromApiAmount(dto.amount, cur),
    category,
    description: dto.description ?? '',
    status: dto.status as TransactionStatus,
    counterpartAccountId: dto.counterpartAccountId,
    transferId: dto.transferId,
    createdAt: date(dto.createdAt, context),
  };
}

/** La pata pendiente que usa `summarizeBalance`, o `null` si el movimiento no es una pata `pending`. */
export function toPendingLeg(transaction: Transaction): PendingLeg | null {
  if (transaction.type !== 'transfer' || transaction.status !== 'pending' || transaction.direction === null) {
    return null;
  }
  return {
    id: transaction.id,
    accountId: transaction.accountId,
    direction: transaction.direction,
    amount: transaction.amount,
  };
}

export function toTransferSnapshot(dto: TransferDto): TransferSnapshot {
  if (!STATUSES.includes(dto.status)) {
    throw new MappingError(`Estado desconocido en transferencia ${dto.id}: ${dto.status}`);
  }
  return {
    id: dto.id,
    status: dto.status as TransactionStatus,
    from: dto.from ? toTransaction(dto.from) : null,
    to: dto.to ? toTransaction(dto.to) : null,
  };
}

// ---------------------------------------------------------------------------
// Dominio → API
// ---------------------------------------------------------------------------

export function toApiNewTransaction(input: NewTransaction) {
  return {
    accountId: input.accountId,
    type: input.type,
    amount: toApiAmount(input.amount),
    category: input.category,
    description: input.description,
  };
}

export function toApiNewTransfer(input: NewTransfer) {
  return {
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    amount: toApiAmount(input.amount),
    description: input.description,
  };
}
