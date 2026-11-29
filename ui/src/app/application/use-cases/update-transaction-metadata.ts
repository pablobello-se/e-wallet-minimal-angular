import { DomainError } from '../../domain/errors';
import { MetadataChanges, MetadataViolation, Transaction, validateMetadataEdit } from '../../domain/transaction';
import { toDomainError } from '../ports/operation-failed';
import { TransactionsRepository } from '../ports/transactions-repository';

export type UpdateMetadataResult =
  | { readonly kind: 'invalid'; readonly violations: readonly MetadataViolation[] }
  | { readonly kind: 'saved'; readonly transaction: Transaction }
  | { readonly kind: 'failed'; readonly error: DomainError };

/**
 * Edición de categoría y descripción. La UI la muestra de forma optimista; si el resultado es `failed`,
 * el store restaura el valor anterior. No hay single-flight: repetir el mismo `PATCH` no duplica nada.
 */
export class UpdateTransactionMetadata {
  constructor(private readonly transactions: TransactionsRepository) {}

  async execute(transaction: Transaction, changes: MetadataChanges): Promise<UpdateMetadataResult> {
    const violations = validateMetadataEdit(transaction, changes);
    if (violations.length > 0) return { kind: 'invalid', violations };

    try {
      return { kind: 'saved', transaction: await this.transactions.updateMetadata(transaction.id, changes) };
    } catch (reason) {
      return { kind: 'failed', error: toDomainError(reason) };
    }
  }
}
