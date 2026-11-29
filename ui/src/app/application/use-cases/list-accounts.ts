import { Account } from '../../domain/account';
import { BalanceSummary, PendingLeg, pendingLegOf, summarizeBalance } from '../../domain/balance';
import { AccountsRepository } from '../ports/accounts-repository';
import { TransactionsRepository } from '../ports/transactions-repository';
import { attempt, Result } from './result';

export interface AccountOverview {
  readonly account: Account;
  readonly balance: BalanceSummary;
}

export interface AccountsSnapshot {
  readonly accounts: readonly AccountOverview[];
  /** Todas las patas pendientes del usuario: el store las necesita para sumar las que crea (`mergePending`). */
  readonly pendingLegs: readonly PendingLeg[];
}

/**
 * Cuentas con su saldo disponible.
 *
 * El orden de las consultas es parte de la regla: **primero las pendientes, después los saldos.**
 * Si una transferencia se liquida entre los dos requests, con este orden se resta dos veces y el disponible
 * queda subestimado (el usuario ve menos de lo que tiene). Con el orden inverso no se restaría nunca y
 * quedaría sobreestimado (vería plata que ya no tiene). Ante la duda, el error cae del lado del usuario.
 */
export class ListAccounts {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly transactions: TransactionsRepository,
  ) {}

  execute(): Promise<Result<AccountsSnapshot>> {
    return attempt(async () => {
      const pending = await this.transactions.listPending();
      const accounts = await this.accounts.list();

      const pendingLegs = pending.map(pendingLegOf).filter((leg): leg is PendingLeg => leg !== null);
      return {
        accounts: accounts.map((account) => ({
          account,
          balance: summarizeBalance(account.id, account.ledger, pendingLegs),
        })),
        pendingLegs,
      };
    });
  }
}
