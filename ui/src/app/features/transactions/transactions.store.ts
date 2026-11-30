import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';

import { NewTransaction, Page } from '../../application/ports/transactions-repository';
import { CreateTransaction } from '../../application/use-cases/create-transaction';
import { ListTransactions } from '../../application/use-cases/list-transactions';
import { SubmitResult } from '../../application/use-cases/result';
import {
  UpdateMetadataResult,
  UpdateTransactionMetadata,
} from '../../application/use-cases/update-transaction-metadata';
import { DomainError } from '../../domain/errors';
import { zero } from '../../domain/money';
import { MetadataChanges, Transaction, validateMetadataEdit } from '../../domain/transaction';
import { Violation } from '../../domain/transfer-policy';
import { AccountsStore } from '../accounts/accounts.store';
import { hasActiveFilters, toQuery, TransactionFilters } from './transaction-filters';
import { toRow, TransactionRow } from './transaction-row';

/**
 * - `empty`: el usuario no tiene movimientos.
 * - `no-results`: hay filtros y ningún movimiento los cumple.
 * - `out-of-range`: la página pedida ya no existe (un link viejo, o se borraron movimientos).
 */
export type TransactionsStatus = 'loading' | 'error' | 'empty' | 'no-results' | 'out-of-range' | 'ready';

interface Loaded {
  readonly filters: TransactionFilters;
  readonly page: Page<Transaction>;
}

/**
 * Estado del listado de movimientos. Los filtros no viven acá sino en la URL: la página los lee y llama a
 * `load`. El store solo guarda la última página cargada, con los filtros con que se pidió.
 */
@Injectable({ providedIn: 'root' })
export class TransactionsStore {
  private readonly listTransactions = inject(ListTransactions);
  private readonly createTransaction = inject(CreateTransaction);
  private readonly updateTransactionMetadata = inject(UpdateTransactionMetadata);
  private readonly accounts = inject(AccountsStore);

  private readonly _loaded = signal<Loaded | null>(null);
  private readonly _error = signal<DomainError | null>(null);
  private readonly _loading = signal(false);

  /** Para descartar respuestas viejas: al escribir en la búsqueda se pueden superponer consultas. */
  private requestId = 0;
  private lastFilters: TransactionFilters | null = null;

  readonly error = this._error.asReadonly();
  readonly total = computed(() => this._loaded()?.page.total ?? 0);
  /** Cargando otra página o filtro, con la anterior visible: no se vuelve al estado de carga. */
  readonly refreshing = computed(() => this._loading() && this._loaded() !== null);

  /** Las cuentas propias definen qué transferencias son "entre tus cuentas" y los nombres de cuenta. */
  readonly rows = computed<TransactionRow[]>(() => {
    const loaded = this._loaded();
    if (!loaded) return [];
    const byId = new Map(this.accounts.accounts().map(({ account }) => [account.id, account]));
    return loaded.page.items.map((t) => toRow(t, byId));
  });

  readonly status = computed<TransactionsStatus>(() => {
    const loaded = this._loaded();
    if (!loaded) return this._error() ? 'error' : 'loading';
    // Sin las cuentas, una transferencia interna se vería como enviada a un tercero.
    if (this.accounts.status() === 'loading') return 'loading';
    if (loaded.page.items.length > 0) return 'ready';
    if (loaded.page.total > 0) return 'out-of-range';
    return hasActiveFilters(loaded.filters) ? 'no-results' : 'empty';
  });

  constructor() {
    // Sin timer propio: las cuentas ya se refrescan solas mientras hay pendientes. Si una pata que la
    // página muestra "en proceso" dejó de estar pendiente, se liquidó, y se recarga la página.
    effect(() => {
      const pending = this.accounts.pendingLegIds();
      untracked(() => {
        const items = this._loaded()?.page.items ?? [];
        const settled = items.some((t) => t.type === 'transfer' && t.status === 'pending' && !pending.has(t.id));
        if (settled && this.accounts.status() !== 'loading') void this.retry();
      });
    });
  }

  async load(filters: TransactionFilters): Promise<void> {
    this.lastFilters = filters;
    const id = ++this.requestId;
    this._loading.set(true);
    const result = await this.listTransactions.execute(toQuery(filters));
    if (id !== this.requestId) return;
    this._loading.set(false);

    if (result.ok) {
      this._loaded.set({ filters, page: result.value });
      this._error.set(null);
    } else {
      // No se conserva la página anterior: era de otros filtros, y mostrarla confundiría.
      this._loaded.set(null);
      this._error.set(result.error);
    }
  }

  retry(): Promise<void> {
    return this.lastFilters ? this.load(this.lastFilters) : Promise.resolve();
  }

  /**
   * Alta de un ingreso o un gasto. El gasto se valida contra el disponible que muestra la pantalla de
   * cuentas. Si se registró, o si no se sabe (sin respuesta), se refrescan cuentas y movimientos: en el
   * segundo caso, el usuario ve en la lista si quedó registrado antes de volver a cargarlo.
   */
  async create(input: NewTransaction): Promise<SubmitResult<Transaction, Violation>> {
    // Sin las cuentas cargadas, disponible cero: bloquea el gasto en lugar de dejarlo pasar sin validar.
    const available = this.accounts.availableOf(input.accountId) ?? zero(input.amount.currency);
    const result = await this.createTransaction.execute(input, available);
    if (result.kind === 'accepted' || result.kind === 'unknown') {
      void this.accounts.load();
      void this.retry();
    }
    return result;
  }

  /** Un movimiento de la página cargada, para editarlo. */
  find(id: string): Transaction | null {
    return this._loaded()?.page.items.find((t) => t.id === id) ?? null;
  }

  /**
   * Edición optimista de categoría y descripción: la lista muestra el cambio al instante y, si el `PATCH`
   * falla, se restaura el valor anterior. Es el único lugar optimista de la app, porque es el único donde
   * equivocarse no afecta al dinero: lo peor es que una etiqueta se vea mal por un instante.
   */
  async updateMetadata(id: string, changes: MetadataChanges): Promise<UpdateMetadataResult> {
    const original = this.find(id);
    if (!original) return { kind: 'failed', error: { kind: 'not-found', resource: 'transaction' } };

    // Lo que viola una regla no se muestra ni por un instante.
    const violations = validateMetadataEdit(original, changes);
    if (violations.length > 0) return { kind: 'invalid', violations };

    const optimistic: Transaction = { ...original, ...changes };
    this.replace(original, optimistic);

    const result = await this.updateTransactionMetadata.execute(original, changes);
    // Solo si la fila sigue siendo la optimista: si la lista se recargó mientras tanto, sus datos son más
    // nuevos que los nuestros, y no se pisan.
    if (result.kind === 'saved') this.replace(optimistic, result.transaction);
    if (result.kind === 'failed') this.replace(optimistic, original);
    return result;
  }

  /** Reemplaza `current` por `next` en la página cargada, comparando por referencia. */
  private replace(current: Transaction, next: Transaction): void {
    this._loaded.update((loaded) =>
      loaded && loaded.page.items.includes(current)
        ? { ...loaded, page: { ...loaded.page, items: loaded.page.items.map((t) => (t === current ? next : t)) } }
        : loaded,
    );
  }
}
