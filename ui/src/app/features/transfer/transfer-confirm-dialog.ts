import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

import { Currency, Money } from '../../domain/money';
import { MoneyPipe } from '../../shared/ui/money.pipe';

export interface TransferConfirmData {
  readonly fromName: string;
  /** El nombre de la cuenta propia, o el número de cuenta de la otra persona. */
  readonly toLabel: string;
  /** Solo si el destino es de otra persona: la moneda que declaró el usuario, que no se puede verificar. */
  readonly declaredCurrency: Currency | null;
  readonly amount: Money;
  readonly availableAfter: Money;
  readonly description: string;
  readonly possibleDuplicate: boolean;
}

/**
 * Confirmación antes de mover plata (D6.4). Devuelve `true` si el usuario confirma. "Cancelar" va primero
 * y recibe el foco: un Enter de más no puede confirmar una transferencia.
 */
@Component({
  selector: 'app-transfer-confirm-dialog',
  imports: [MatButtonModule, MatDialogModule, MoneyPipe],
  template: `
    <h2 mat-dialog-title>Confirmá la transferencia</h2>

    <mat-dialog-content>
      <dl class="confirm">
        <dt>Desde</dt>
        <dd>{{ data.fromName }}</dd>
        <dt>Hacia</dt>
        <dd>{{ data.toLabel }}{{ data.declaredCurrency ? ' (otra persona)' : '' }}</dd>
        <dt>Monto</dt>
        <dd class="confirm__amount">{{ data.amount | money }} ({{ data.amount.currency }})</dd>
        <dt>Disponible después</dt>
        <dd>{{ data.availableAfter | money }}</dd>
        @if (data.description) {
          <dt>Descripción</dt>
          <dd>{{ data.description }}</dd>
        }
      </dl>

      @if (data.declaredCurrency) {
        <p class="confirm__warning">
          No podemos verificar la cuenta de otra persona. Revisá que {{ data.toLabel }} exista y sea en
          {{ data.declaredCurrency }}: si la moneda no coincide, la transferencia se registra mal y no se puede revertir.
        </p>
      }
      @if (data.possibleDuplicate) {
        <p class="confirm__warning">Hace un momento hiciste una transferencia igual. ¿Querés hacerla de nuevo?</p>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">Cancelar</button>
      <button mat-flat-button type="button" class="confirm__submit" [mat-dialog-close]="true">Transferir</button>
    </mat-dialog-actions>
  `,
  styles: `
    .confirm {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 8px 16px;
      margin: 0;
    }
    .confirm dt {
      color: var(--mat-sys-on-surface-variant);
    }
    .confirm dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .confirm__amount {
      font: var(--mat-sys-title-medium);
    }
    .confirm__warning {
      margin: 16px 0 0;
      padding: 12px;
      border-radius: 8px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferConfirmDialog {
  protected readonly data = inject<TransferConfirmData>(MAT_DIALOG_DATA);
}
