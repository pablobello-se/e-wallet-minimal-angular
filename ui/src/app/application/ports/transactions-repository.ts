import { Money } from '../../domain/money';
import {
  Category,
  MetadataChanges,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '../../domain/transaction';

export interface TransactionQuery {
  readonly accountId?: string;
  readonly type?: TransactionType;
  readonly category?: Category;
  readonly status?: TransactionStatus;
  readonly search?: string;
  /** Desde 1. */
  readonly page: number;
  /** La API acepta hasta 50. */
  readonly pageSize: number;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface NewTransaction {
  readonly accountId: string;
  readonly type: 'income' | 'expense';
  /** En la moneda de la cuenta. */
  readonly amount: Money;
  readonly category: Category;
  readonly description: string;
}

export abstract class TransactionsRepository {
  abstract list(query: TransactionQuery): Promise<Page<Transaction>>;
  /** Todas las patas de transferencias `pending` del usuario, de todas sus cuentas (recorre todas las páginas). */
  abstract listPending(): Promise<Transaction[]>;
  abstract create(input: NewTransaction): Promise<Transaction>;
  abstract updateMetadata(id: string, changes: MetadataChanges): Promise<Transaction>;
}
