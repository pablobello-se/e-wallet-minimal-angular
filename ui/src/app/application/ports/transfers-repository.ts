import { Money } from '../../domain/money';
import { TransferStatus } from '../../domain/polling-policy';
import { Transaction } from '../../domain/transaction';

export interface NewTransfer {
  readonly fromAccountId: string;
  readonly toAccountId: string;
  /** En la moneda de la cuenta de origen. */
  readonly amount: Money;
  readonly description: string;
}

/**
 * Una transferencia con sus patas.
 * - La respuesta del `POST` trae las dos patas.
 * - `GET /transfers/:id` trae solo las patas de cuentas del usuario: en una transferencia hacia otro usuario,
 *   `to` es `null`; en una recibida, `from` es `null`.
 */
export interface TransferSnapshot {
  readonly id: string;
  readonly status: TransferStatus;
  readonly from: Transaction | null;
  readonly to: Transaction | null;
}

export abstract class TransfersRepository {
  /** Nunca se reintenta automáticamente: la API no es idempotente. */
  abstract create(input: NewTransfer): Promise<TransferSnapshot>;
  abstract get(id: string): Promise<TransferSnapshot>;
}
