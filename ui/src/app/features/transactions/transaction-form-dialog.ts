import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { Account } from '../../domain/account';
import { formatMoney, parseMoney } from '../../domain/money';
import { categoriesFor, Category, categoryLabel } from '../../domain/transaction';
import { MAX_DESCRIPTION_LENGTH, validateTransaction } from '../../domain/transfer-policy';
import { errorMessage } from '../../shared/ui/error-message';
import { MoneyPipe } from '../../shared/ui/money.pipe';
import { parseErrorMessage, violationMessage } from '../../shared/ui/violation-message';
import { AccountsStore } from '../accounts/accounts.store';
import { TransactionsStore } from './transactions.store';

export interface TransactionFormData {
  /** Cuenta preseleccionada, por ejemplo la del filtro del listado. */
  readonly accountId: string | null;
}

/** `unknown`: no hubo respuesta y no se sabe si se registró. */
export type TransactionFormResult = 'created' | 'unknown';

type FormType = 'income' | 'expense';

/**
 * Alta de un ingreso o un gasto. Sin confirmación: no mueve plata entre personas y se puede ver en la lista.
 * Las reglas son las del dominio; acá solo se decide cuándo mostrar cada mensaje.
 */
@Component({
  selector: 'app-transaction-form-dialog',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MoneyPipe,
    ReactiveFormsModule,
  ],
  templateUrl: './transaction-form-dialog.html',
  styleUrl: './transaction-form-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionFormDialog {
  private readonly dialogRef = inject<MatDialogRef<TransactionFormDialog, TransactionFormResult>>(MatDialogRef);
  private readonly store = inject(TransactionsStore);
  protected readonly accounts = inject(AccountsStore);
  private readonly data = inject<TransactionFormData>(MAT_DIALOG_DATA);

  protected readonly maxDescription = MAX_DESCRIPTION_LENGTH;

  protected readonly type = signal<FormType>('expense');
  private readonly chosenAccountId = signal<string | null>(this.data.accountId);
  /**
   * El monto es el único campo con `FormControl`: `matInput` solo marca el campo como inválido
   * (`aria-invalid`, color, `mat-error` asociado por `aria-describedby`) si tiene un control.
   * La validación sigue siendo la del dominio; el control solo la refleja.
   */
  protected readonly amountControl = new FormControl('', { nonNullable: true });
  protected readonly amountText = toSignal(this.amountControl.valueChanges, { initialValue: '' });
  /** Muestra el error apenas existe: cuándo mostrarlo ya lo decide `amountError`. */
  protected readonly showWhenInvalid: ErrorStateMatcher = { isErrorState: (control) => !!control?.invalid };
  private readonly amountTouched = signal(false);
  protected readonly category = signal<Category>('other');
  protected readonly description = signal('');
  private readonly submitted = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);

  /** La elegida, o la primera. `null` mientras no haya cuentas cargadas. */
  protected readonly account = computed<Account | null>(() => {
    const all = this.accounts.accounts();
    const chosen = all.find((a) => a.account.id === this.chosenAccountId());
    return (chosen ?? (all.length > 0 ? all[0] : null))?.account ?? null;
  });

  protected readonly categories = computed(() =>
    categoriesFor(this.type()).map((value) => ({ value, label: categoryLabel(value) })),
  );

  /** El monto se interpreta en la moneda de la cuenta elegida. */
  private readonly parsed = computed(() => {
    const account = this.account();
    return account ? parseMoney(this.amountText(), account.currency) : null;
  });

  private readonly violations = computed(() => {
    const parsed = this.parsed();
    const account = this.account();
    const available = account && this.accounts.availableOf(account.id);
    if (!parsed?.ok || !available) return [];
    return validateTransaction({ type: this.type(), amount: parsed.value, description: this.description() }, available);
  });

  /**
   * Un formato inválido se muestra recién al salir del campo (o al enviar), para no marcar error mientras
   * se escribe. Una regla violada (fondos) se muestra al instante: es información, no un error de tipeo.
   */
  protected readonly amountError = computed<string | null>(() => {
    const parsed = this.parsed();
    if (!parsed) return null;
    if (!parsed.ok) return this.amountTouched() || this.submitted() ? parseErrorMessage(parsed.error) : null;
    const violation = this.violations().find((v) => v.code !== 'description-too-long');
    return violation ? violationMessage(violation) : null;
  });

  /**
   * Cómo se interpretó el monto. Evita la ambigüedad del separador: "10.050" es diez mil cincuenta en
   * es-AR, pero alguien acostumbrado al punto decimal pudo querer decir diez con cinco centavos.
   */
  protected readonly preview = computed(() => {
    const parsed = this.parsed();
    return parsed?.ok && !this.amountError() ? `Se va a registrar ${formatMoney(parsed.value)}` : null;
  });

  constructor() {
    // El disponible que valida el gasto tiene que estar fresco.
    void this.accounts.load();

    effect(() => {
      // Cada cambio de valor revalida el control y borra los errores, aunque el mensaje siga siendo el
      // mismo: leer el texto hace que el effect corra en cada tecla y los vuelva a poner.
      this.amountText();
      const error = this.amountError();
      this.amountControl.setErrors(error ? { domain: error } : null);
    });
  }

  protected setType(type: FormType): void {
    this.type.set(type);
    if (!categoriesFor(type).includes(this.category())) this.category.set('other');
  }

  protected setAccount(accountId: string): void {
    this.chosenAccountId.set(accountId);
  }

  protected touchAmount(): void {
    this.amountTouched.set(true);
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    const account = this.account();
    const parsed = this.parsed();
    if (this.submitting() || !account || !parsed?.ok || this.violations().length > 0) return;

    this.submitError.set(null);
    this.submitting.set(true);
    const result = await this.store.create({
      accountId: account.id,
      type: this.type(),
      amount: parsed.value,
      category: this.category(),
      description: this.description().trim(),
    });
    this.submitting.set(false);

    switch (result.kind) {
      case 'accepted':
        this.dialogRef.close('created');
        return;
      case 'unknown':
        this.dialogRef.close('unknown');
        return;
      case 'rejected':
        this.submitError.set(errorMessage(result.error));
        return;
      case 'invalid':
      case 'busy':
        // `invalid` ya se muestra en el campo; `busy` es el doble click que single-flight ignoró.
        return;
    }
  }
}
