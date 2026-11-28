import { Currency, Money } from './money';

/** Una cuenta propia del usuario. */
export interface Account {
  readonly id: string;
  readonly name: string;
  readonly currency: Currency;
  /** "Saldo" de la API: suma de movimientos completados. El disponible se calcula con `summarizeBalance`. */
  readonly ledger: Money;
}
