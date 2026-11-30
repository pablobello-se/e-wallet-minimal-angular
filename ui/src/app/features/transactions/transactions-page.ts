import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorIntl, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';

import { offersRetry } from '../../domain/errors';
import { canEdit, categoryLabel, CATEGORIES, MetadataChanges } from '../../domain/transaction';
import { errorMessage } from '../../shared/ui/error-message';
import { spanishPaginatorIntl } from '../../shared/ui/paginator-intl';
import { AccountsStore } from '../accounts/accounts.store';
import {
  changeFilters,
  changePage,
  DEFAULT_FILTERS,
  FilterChanges,
  PAGE_SIZES,
  parseFilters,
  toQueryParams,
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  TransactionFilters,
} from './transaction-filters';
import { TransactionEditData, TransactionEditDialog } from './transaction-edit-dialog';
import { TransactionFormData, TransactionFormDialog, TransactionFormResult } from './transaction-form-dialog';
import { STATUS_LABELS, TYPE_LABELS } from './transaction-row';
import { TransactionsStore } from './transactions.store';

/** Cuánto se espera después de la última tecla antes de buscar. */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * Listado de movimientos. La URL es la fuente de verdad de los filtros: los controles no guardan estado,
 * navegan; y cada cambio de URL (incluido "atrás") dispara una carga.
 */
@Component({
  selector: 'app-transactions-page',
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  providers: [{ provide: MatPaginatorIntl, useFactory: spanishPaginatorIntl }],
  templateUrl: './transactions-page.html',
  styleUrl: './transactions-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionsPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly store = inject(TransactionsStore);
  protected readonly accounts = inject(AccountsStore);

  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly filters = computed(() => {
    const params = this.params();
    return parseFilters(Object.fromEntries(params.keys.map((key) => [key, params.get(key)])));
  });

  protected readonly types = TRANSACTION_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }));
  protected readonly statuses = TRANSACTION_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }));
  // Se puede filtrar por `transfer`, aunque no se pueda elegir al cargar un movimiento.
  protected readonly categories = CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }));
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly errorMessage = errorMessage;
  protected readonly offersRetry = offersRetry;

  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Para los nombres de cuenta, el selector y saber qué transferencias son internas.
    void this.accounts.load();

    effect(() => {
      const filters = this.filters();
      untracked(() => void this.store.load(filters));
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  protected apply(changes: FilterChanges): void {
    this.navigate(changeFilters(this.filters(), changes));
  }

  protected onSearch(value: string): void {
    clearTimeout(this.searchTimer);
    // `replaceUrl`: cada búsqueda no deja una entrada en el historial, si no "atrás" iría letra por letra.
    this.searchTimer = setTimeout(() => this.navigate(changeFilters(this.filters(), { search: value }), true), SEARCH_DEBOUNCE_MS);
  }

  protected onPage(event: PageEvent): void {
    this.navigate(changePage(this.filters(), event.pageIndex + 1, event.pageSize));
  }

  protected clearFilters(): void {
    clearTimeout(this.searchTimer);
    this.navigate({ ...DEFAULT_FILTERS, pageSize: this.filters().pageSize });
  }

  protected openNew(): void {
    this.dialog
      .open<TransactionFormDialog, TransactionFormData, TransactionFormResult>(TransactionFormDialog, {
        data: { accountId: this.filters().accountId },
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((result) => {
        if (result === 'created') {
          this.snackBar.open('Movimiento registrado.', undefined, { duration: 4000 });
        } else if (result === 'unknown') {
          // Sin "Reintentar": un segundo envío podría duplicarlo. El listado ya se está refrescando.
          this.snackBar.open('No pudimos confirmar si se registró. Revisá la lista antes de cargarlo de nuevo.', 'Entendido');
        }
      });
  }

  protected openEdit(id: string): void {
    const transaction = this.store.find(id);
    if (!transaction || !canEdit(transaction)) return;

    this.dialog
      .open<TransactionEditDialog, TransactionEditData, MetadataChanges>(TransactionEditDialog, {
        data: { transaction },
      })
      .afterClosed()
      .subscribe(async (changes) => {
        if (!changes) return;
        // El store ya muestra el cambio; si falla, lo deshace y acá se avisa.
        const result = await this.store.updateMetadata(id, changes);
        if (result.kind === 'failed') {
          this.snackBar.open(`No pudimos guardar el cambio. ${errorMessage(result.error)}`, 'Entendido');
        }
      });
  }

  protected firstPage(): void {
    this.navigate({ ...this.filters(), page: 1 });
  }

  private navigate(filters: TransactionFilters, replaceUrl = false): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: toQueryParams(filters), replaceUrl });
  }
}
