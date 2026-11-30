import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { CURRENCIES, Currency, formatMoney, subtract } from '../../domain/money';
import { MAX_DESCRIPTION_LENGTH, TransferDraft, validateTransfer } from '../../domain/transfer-policy';
import { mirrorDomainError, showWhenInvalid } from '../../shared/ui/domain-error';
import { MoneyPipe } from '../../shared/ui/money.pipe';
import { AccountsStore } from '../accounts/accounts.store';
import { TransferConfirmData, TransferConfirmDialog } from './transfer-confirm-dialog';
import {
  buildTransferDraft,
  FieldErrors,
  fieldErrors,
  rejectionError,
  TransferField,
  TransferFormValue,
} from './transfer-form';
import { TransferPhase, TransferStore } from './transfer.store';

/** Lo que se muestra del envío una vez que el formulario desaparece. */
interface SentSummary {
  readonly amount: string;
  readonly fromName: string;
  readonly toLabel: string;
  readonly fromAccountId: string;
}

/**
 * Transferencia: formulario → confirmación → envío → seguimiento → resultado.
 * Las reglas son del dominio (`validateTransfer`) y el flujo, de `TransferStore`. Acá se decide qué
 * error mostrar en qué campo y cuándo.
 */
@Component({
  selector: 'app-transfer-page',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    MoneyPipe,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './transfer-page.html',
  styleUrl: './transfer-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferPage {
  private readonly dialog = inject(MatDialog);
  protected readonly store = inject(TransferStore);
  protected readonly accounts = inject(AccountsStore);

  protected readonly currencies = CURRENCIES;
  protected readonly maxDescription = MAX_DESCRIPTION_LENGTH;
  protected readonly showWhenInvalid = showWhenInvalid;

  protected readonly form = new FormGroup({
    from: new FormControl<string | null>(null),
    target: new FormControl<'own' | 'external'>('own', { nonNullable: true }),
    toOwn: new FormControl<string | null>(null),
    toExternal: new FormControl('', { nonNullable: true }),
    currency: new FormControl<Currency | null>(null),
    amount: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
  });

  private readonly formChanges = toSignal(this.form.valueChanges);
  private readonly value = computed<TransferFormValue>(() => {
    this.formChanges();
    const v = this.form.getRawValue();
    return {
      fromAccountId: v.from,
      target: v.target,
      toOwnAccountId: v.toOwn,
      toExternalId: v.toExternal,
      declaredCurrency: v.currency,
      amountText: v.amount,
      description: v.description,
    };
  });

  /** Se intentó continuar: desde ahí se muestran también los campos que faltan completar. */
  private readonly attempted = signal(false);
  private readonly amountTouched = signal(false);
  /** Rechazos de la API, en su campo. Se borran al editar el formulario. */
  private readonly serverErrors = signal<FieldErrors>({});
  protected readonly generalError = signal<string | null>(null);
  protected readonly sent = signal<SentSummary | null>(null);

  private readonly ownAccounts = computed(() => this.accounts.accounts().map((a) => a.account));
  protected readonly target = computed(() => this.value().target);
  protected readonly fromAccount = computed(
    () => this.ownAccounts().find((a) => a.id === this.value().fromAccountId) ?? null,
  );
  protected readonly fromAvailable = computed(() => {
    const from = this.fromAccount();
    return from ? this.accounts.availableOf(from.id) : null;
  });
  /** "Mis cuentas" sin la de origen. */
  protected readonly destinations = computed(() =>
    this.accounts.accounts().filter((a) => a.account.id !== this.value().fromAccountId),
  );

  private readonly draft = computed(() => buildTransferDraft(this.value(), this.ownAccounts()));
  private readonly violations = computed(() => {
    const draft = this.draft();
    const available = this.fromAvailable();
    return draft.ok && available ? validateTransfer(draft.draft, available) : [];
  });

  /**
   * Las reglas violadas (fondos, moneda, misma cuenta) se muestran al instante. Lo que falta completar,
   * recién al intentar continuar; y un monto mal escrito, al salir del campo.
   */
  private readonly errors = computed<FieldErrors>(() => {
    const draft = this.draft();
    const pending: FieldErrors = {};
    if (!draft.ok) {
      for (const [field, message] of Object.entries(draft.errors) as [TransferField, string][]) {
        const visible = this.attempted() || (field === 'amount' && this.amountTouched());
        if (visible) pending[field] = message;
      }
    }
    return { ...pending, ...fieldErrors(this.violations()), ...this.serverErrors() };
  });

  protected readonly fromError = this.errorOf('from');
  protected readonly toError = this.errorOf('to');
  protected readonly currencyError = this.errorOf('currency');
  protected readonly amountError = this.errorOf('amount');
  protected readonly descriptionError = this.errorOf('description');

  /** Cómo se interpretó el monto, como en el alta de movimientos. */
  protected readonly preview = computed(() => {
    const draft = this.draft();
    return draft.ok && !this.amountError() ? `Se van a transferir ${formatMoney(draft.draft.amount)}` : null;
  });

  /** Lo que anuncia el lector de pantalla en cada momento del envío. */
  protected readonly announcement = computed(() => announce(this.store.phase()));
  protected readonly showForm = computed(() => ['idle', 'sending'].includes(this.store.phase().kind));

  constructor() {
    // El disponible que valida la transferencia tiene que estar fresco (D3).
    void this.accounts.load();

    const c = this.form.controls;
    mirrorDomainError(c.from, this.fromError);
    mirrorDomainError(c.toOwn, this.toError);
    mirrorDomainError(c.toExternal, this.toError);
    mirrorDomainError(c.currency, this.currencyError);
    mirrorDomainError(c.amount, this.amountError);
    mirrorDomainError(c.description, this.descriptionError);

    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.serverErrors.set({});
      this.generalError.set(null);
    });
    // Si el origen pasa a ser el destino elegido, el destino se limpia: ya no está en la lista.
    c.from.valueChanges.pipe(takeUntilDestroyed()).subscribe((from) => {
      if (from && from === c.toOwn.value) c.toOwn.setValue(null);
    });

    // Al salir de la pantalla se deja de seguir la transferencia. Las cuentas se siguen refrescando solas.
    inject(DestroyRef).onDestroy(() => this.store.reset());
  }

  protected touchAmount(): void {
    this.amountTouched.set(true);
  }

  protected async continue(): Promise<void> {
    this.attempted.set(true);
    const result = this.draft();
    const available = this.fromAvailable();
    if (!result.ok || !available || this.violations().length > 0 || this.store.phase().kind !== 'idle') return;
    const draft = result.draft;

    const data: TransferConfirmData = {
      fromName: this.fromAccount()!.name,
      toLabel: this.toLabel(draft),
      declaredCurrency: draft.to.kind === 'external' ? draft.to.currency : null,
      amount: draft.amount,
      availableAfter: subtract(available, draft.amount),
      description: draft.description,
      possibleDuplicate: this.store.isPossibleDuplicate(draft),
    };
    const confirmed = await firstValueFrom(
      this.dialog.open<TransferConfirmDialog, TransferConfirmData, boolean>(TransferConfirmDialog, { data }).afterClosed(),
    );
    if (!confirmed) return;

    this.sent.set({
      amount: formatMoney(draft.amount),
      fromName: data.fromName,
      toLabel: data.toLabel,
      fromAccountId: draft.from.accountId,
    });
    const outcome = await this.store.submit(draft);
    if (outcome.kind === 'rejected') {
      const { field, message } = rejectionError(outcome.error);
      if (field) this.serverErrors.set({ [field]: message });
      else this.generalError.set(message);
    }
  }

  /** Arranca de cero (D6.5): el formulario vacío, sin errores de antes. */
  protected newTransfer(): void {
    this.store.reset();
    this.form.reset({ target: 'own' });
    this.attempted.set(false);
    this.amountTouched.set(false);
    this.sent.set(null);
  }

  /** Moneda real de la pata destino, si llegó en otra que la de origen (incidente de moneda). */
  protected receivedCurrency(phase: TransferPhase): Currency | null {
    if (phase.kind !== 'tracking' && phase.kind !== 'finished') return null;
    return phase.accepted.currencyIncident ? (phase.accepted.transfer.to?.amount.currency ?? null) : null;
  }

  private toLabel(draft: TransferDraft): string {
    if (draft.to.kind === 'external') return draft.to.accountId;
    return this.ownAccounts().find((a) => a.id === draft.to.accountId)?.name ?? draft.to.accountId;
  }

  private errorOf(field: TransferField): Signal<string | null> {
    return computed(() => this.errors()[field] ?? null);
  }
}

function announce(phase: TransferPhase): string {
  switch (phase.kind) {
    case 'idle':
      return '';
    case 'sending':
      return 'Enviando la transferencia…';
    case 'tracking':
      return 'Procesando…';
    case 'unknown':
      return 'No sabemos si se realizó la transferencia.';
    case 'finished':
      switch (phase.status) {
        case 'completed':
          return 'Transferencia completada.';
        case 'failed':
          return 'La transferencia falló.';
        case 'gave-up':
          return 'La transferencia sigue en proceso.';
      }
  }
}
