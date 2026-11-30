import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { formatMoney } from '../../domain/money';
import {
  categoriesFor,
  Category,
  categoryLabel,
  EditableTransaction,
  MetadataChanges,
} from '../../domain/transaction';
import { MAX_DESCRIPTION_LENGTH } from '../../domain/transfer-policy';
import { TYPE_LABELS } from './transaction-row';

export interface TransactionEditData {
  readonly transaction: EditableTransaction;
}

/**
 * Edición de categoría y descripción. Es solo el formulario: al guardar se cierra al instante y devuelve
 * lo que cambió, y el listado lo aplica de forma optimista. Monto, tipo y cuenta no se editan.
 */
@Component({
  selector: 'app-transaction-edit-dialog',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  templateUrl: './transaction-edit-dialog.html',
  styles: `
    .edit {
      display: flex;
      flex-direction: column;
      min-width: min(400px, 80vw);
    }
    .edit__summary {
      margin: 0 0 12px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionEditDialog {
  private readonly dialogRef = inject<MatDialogRef<TransactionEditDialog, MetadataChanges>>(MatDialogRef);
  protected readonly transaction = inject<TransactionEditData>(MAT_DIALOG_DATA).transaction;

  protected readonly maxDescription = MAX_DESCRIPTION_LENGTH;
  protected readonly summary = `${TYPE_LABELS[this.transaction.type]} de ${formatMoney(this.transaction.amount)}`;

  protected readonly category = signal<Category>(this.transaction.category);
  protected readonly description = signal(this.transaction.description);

  /**
   * Un movimiento viejo puede tener una categoría que hoy no corresponde a su tipo (la API no lo impide):
   * se la ofrece igual, para que el select no quede vacío, pero no se puede volver a elegir si se cambia.
   */
  protected readonly categories = computed(() => {
    const allowed = categoriesFor(this.transaction.type);
    const current = this.transaction.category;
    return (allowed.includes(current) ? allowed : [current, ...allowed]).map((value) => ({
      value,
      label: categoryLabel(value),
    }));
  });

  protected save(): void {
    const changes: { category?: Category; description?: string } = {};
    const description = this.description().trim();
    if (this.category() !== this.transaction.category) changes.category = this.category();
    if (description !== this.transaction.description) changes.description = description;
    this.dialogRef.close(Object.keys(changes).length > 0 ? changes : undefined);
  }
}
