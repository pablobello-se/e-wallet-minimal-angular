import { Account } from '../../domain/account';

export abstract class AccountsRepository {
  /** Las cuentas propias, con su saldo contable. */
  abstract list(): Promise<Account[]>;
}
