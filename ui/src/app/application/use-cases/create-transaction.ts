import { sendOutcomeFromError } from '../../domain/errors';
import { Money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { validateTransaction, Violation } from '../../domain/transfer-policy';
import { toDomainError } from '../ports/operation-failed';
import { NewTransaction, TransactionsRepository } from '../ports/transactions-repository';
import { SubmitResult } from './result';
import { BUSY, SingleFlight } from './single-flight';

/** Alta de un ingreso o un gasto. Los gastos aplican la misma regla de fondos que las transferencias. */
export class CreateTransaction {
  private readonly flight = new SingleFlight();

  constructor(private readonly transactions: TransactionsRepository) {}

  /** @param available disponible de la cuenta, en su moneda. */
  async execute(input: NewTransaction, available: Money): Promise<SubmitResult<Transaction, Violation>> {
    const result = await this.flight.run(async (): Promise<SubmitResult<Transaction, Violation>> => {
      const violations = validateTransaction(input, available);
      if (violations.length > 0) return { kind: 'invalid', violations };

      try {
        return { kind: 'accepted', value: await this.transactions.create(input) };
      } catch (reason) {
        return sendOutcomeFromError(toDomainError(reason));
      }
    });
    return result === BUSY ? { kind: 'busy' } : result;
  }
}
