import { Transaction } from '../../domain/transaction';
import { Page, TransactionQuery, TransactionsRepository } from '../ports/transactions-repository';
import { attempt, Result } from './result';

export class ListTransactions {
  constructor(private readonly transactions: TransactionsRepository) {}

  execute(query: TransactionQuery): Promise<Result<Page<Transaction>>> {
    return attempt(() => this.transactions.list(query));
  }
}
