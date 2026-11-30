import { inject, Injectable, signal } from '@angular/core';

import { Scheduler } from '../../application/ports/scheduler';
import { AcceptedTransfer, CreateTransfer, TransferSubmitResult } from '../../application/use-cases/create-transfer';
import { TrackTransfer } from '../../application/use-cases/track-transfer';
import { PendingLeg, pendingLegOf } from '../../domain/balance';
import { zero } from '../../domain/money';
import { isPossibleDuplicate, RecentTransfer, TransferDraft } from '../../domain/transfer-policy';
import { AccountsStore } from '../accounts/accounts.store';
import { TransactionsStore } from '../transactions/transactions.store';

/**
 * - `idle`: el formulario.
 * - `sending`: el `POST` está en vuelo.
 * - `tracking`: aceptada; se consulta su estado hasta que se liquide.
 * - `finished`: estado final, o `gave-up` si se agotó el tiempo (sigue en proceso; no es un error).
 * - `unknown`: no hubo respuesta al `POST`. No se sabe si se creó, y no se reintenta.
 */
export type TransferPhase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'sending' }
  | { readonly kind: 'tracking'; readonly accepted: AcceptedTransfer }
  | {
      readonly kind: 'finished';
      readonly status: 'completed' | 'failed' | 'gave-up';
      readonly accepted: AcceptedTransfer;
    }
  | { readonly kind: 'unknown' };

/**
 * El flujo de una transferencia, de punta a punta. Las reglas son de los casos de uso: single-flight y
 * validación en `CreateTransfer`, polling en `TrackTransfer`. Acá se decide qué ve el usuario en cada momento.
 */
@Injectable({ providedIn: 'root' })
export class TransferStore {
  private readonly createTransfer = inject(CreateTransfer);
  private readonly trackTransfer = inject(TrackTransfer);
  private readonly scheduler = inject(Scheduler);
  private readonly accounts = inject(AccountsStore);
  private readonly transactions = inject(TransactionsStore);

  private readonly _phase = signal<TransferPhase>({ kind: 'idle' });
  readonly phase = this._phase.asReadonly();

  /** Transferencias aceptadas en esta sesión, para avisar de un posible duplicado. */
  private readonly recent: RecentTransfer[] = [];
  private tracking: AbortController | null = null;

  /** Misma cuenta de origen, mismo destino y mismo monto en los últimos 2 minutos. */
  isPossibleDuplicate(draft: TransferDraft): boolean {
    return isPossibleDuplicate(draft, this.recent, new Date(this.scheduler.now()));
  }

  async submit(draft: TransferDraft): Promise<TransferSubmitResult> {
    // Después de un resultado no se reenvía: "Nueva transferencia" arranca de cero (D6.5).
    if (this._phase().kind !== 'idle') return { kind: 'busy' };

    // Sin el disponible cargado, cero: bloquea el envío en lugar de dejarlo pasar sin validar.
    const available = this.accounts.availableOf(draft.from.accountId) ?? zero(draft.amount.currency);
    this._phase.set({ kind: 'sending' });
    const result = await this.createTransfer.execute(draft, available);

    switch (result.kind) {
      case 'accepted':
        this.recent.push({
          fromAccountId: draft.from.accountId,
          toAccountId: draft.to.accountId,
          amount: draft.amount,
          createdAt: new Date(this.scheduler.now()),
        });
        this.accounts.addPending(this.ownPendingLegs(result.value));
        void this.track(result.value);
        break;
      case 'unknown':
        this._phase.set({ kind: 'unknown' });
        this.refresh();
        break;
      case 'rejected':
        this._phase.set({ kind: 'idle' });
        // El disponible que mostraba la pantalla era viejo: se actualiza para que el usuario vea el real.
        if (result.error.kind === 'insufficient-funds') void this.accounts.load();
        break;
      case 'invalid':
      case 'busy':
        this._phase.set({ kind: 'idle' });
        break;
    }
    return result;
  }

  /** "Nueva transferencia", o salir de la pantalla: deja de seguir la anterior. */
  reset(): void {
    this.tracking?.abort();
    this.tracking = null;
    this._phase.set({ kind: 'idle' });
  }

  private async track(accepted: AcceptedTransfer): Promise<void> {
    const controller = new AbortController();
    this.tracking = controller;
    this._phase.set({ kind: 'tracking', accepted });

    const result = await this.trackTransfer.execute(accepted.transfer.id, controller.signal);
    if (controller.signal.aborted || result.kind === 'aborted') return;

    this._phase.set({ kind: 'finished', status: result.kind, accepted });
    this.refresh();
  }

  /** Las patas pendientes de cuentas propias (en una transferencia a otra persona, la de destino es ajena). */
  private ownPendingLegs(accepted: AcceptedTransfer): PendingLeg[] {
    return [accepted.transfer.from, accepted.transfer.to]
      .map((t) => (t ? pendingLegOf(t) : null))
      .filter((leg): leg is PendingLeg => leg !== null && this.accounts.availableOf(leg.accountId) !== null);
  }

  private refresh(): void {
    void this.accounts.load();
    void this.transactions.retry();
  }
}
