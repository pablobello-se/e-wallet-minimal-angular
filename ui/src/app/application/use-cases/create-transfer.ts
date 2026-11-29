import { sendOutcomeFromError } from '../../domain/errors';
import { Money } from '../../domain/money';
import { hasCurrencyIncident, TransferDraft, validateTransfer, Violation } from '../../domain/transfer-policy';
import { AccountDirectory } from '../ports/account-directory';
import { toDomainError } from '../ports/operation-failed';
import { TransferSnapshot, TransfersRepository } from '../ports/transfers-repository';
import { SubmitResult } from './result';
import { BUSY, SingleFlight } from './single-flight';

export interface AcceptedTransfer {
  readonly transfer: TransferSnapshot;
  /**
   * La pata destino llegó en otra moneda que la de origen: la moneda declarada era incorrecta y la
   * transferencia quedó mal registrada. No se puede revertir; la UI lo informa como incidente.
   */
  readonly currencyIncident: boolean;
}

export type TransferSubmitResult = SubmitResult<AcceptedTransfer, Violation>;

/**
 * Crear una transferencia:
 * 1. single-flight: si hay un envío en curso, se ignora (`busy`);
 * 2. si el destino es de otro usuario y su moneda se puede verificar, se usa la verificada;
 * 3. se valida con la política del dominio (moneda, fondos contra el disponible, descripción);
 * 4. se envía, una sola vez: nunca se reintenta;
 * 5. se detecta un incidente de moneda con la pata destino de la respuesta.
 */
export class CreateTransfer {
  private readonly flight = new SingleFlight();

  constructor(
    private readonly transfers: TransfersRepository,
    private readonly directory: AccountDirectory,
  ) {}

  /** @param available disponible de la cuenta de origen. */
  async execute(draft: TransferDraft, available: Money): Promise<TransferSubmitResult> {
    const result = await this.flight.run(() => this.submit(draft, available));
    return result === BUSY ? { kind: 'busy' } : result;
  }

  private async submit(draft: TransferDraft, available: Money): Promise<TransferSubmitResult> {
    const resolved = await this.withVerifiedCurrency(draft);

    const violations = validateTransfer(resolved, available);
    if (violations.length > 0) return { kind: 'invalid', violations };

    try {
      const transfer = await this.transfers.create({
        fromAccountId: resolved.from.accountId,
        toAccountId: resolved.to.accountId,
        amount: resolved.amount,
        description: resolved.description,
      });
      const received = transfer.to?.amount.currency;
      return {
        kind: 'accepted',
        value: {
          transfer,
          currencyIncident: received !== undefined && hasCurrencyIncident(resolved.from.currency, received),
        },
      };
    } catch (reason) {
      return sendOutcomeFromError(toDomainError(reason));
    }
  }

  /** Hoy el directorio siempre responde "desconocida" y se usa la declarada. Si falla, también. */
  private async withVerifiedCurrency(draft: TransferDraft): Promise<TransferDraft> {
    if (draft.to.kind !== 'external') return draft;
    const verified = await this.directory.currencyOf(draft.to.accountId).catch(() => null);
    return verified ? { ...draft, to: { ...draft.to, currency: verified, currencySource: 'verified' } } : draft;
  }
}
