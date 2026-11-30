import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';

import { Scheduler } from '../../application/ports/scheduler';
import { AccountsSnapshot, ListAccounts } from '../../application/use-cases/list-accounts';
import { mergePending, PendingLeg, summarizeBalance } from '../../domain/balance';
import { DomainError } from '../../domain/errors';
import { Money } from '../../domain/money';

/** Cada cuánto se refresca mientras haya transferencias en proceso. */
export const PENDING_REFRESH_INTERVAL_MS = 2000;
/** Si una pendiente no se liquida en este tiempo (la API se reinició), se deja de refrescar solo. */
export const PENDING_REFRESH_LIMIT_MS = 16000;

export type AccountsStatus = 'loading' | 'error' | 'empty' | 'ready';

/**
 * Estado de las cuentas para la UI. Es global (lo van a usar también movimientos y transferencias para
 * conocer el disponible), y no tiene reglas: el disponible lo calcula `ListAccounts` con el dominio.
 *
 * Se refresca:
 * - al entrar a la pantalla;
 * - al volver a la pestaña;
 * - solo, cada 2 s, mientras haya transferencias en proceso, para que "En proceso" pase a "Saldo" sin recargar.
 */
@Injectable({ providedIn: 'root' })
export class AccountsStore {
  private readonly listAccounts = inject(ListAccounts);
  private readonly scheduler = inject(Scheduler);

  private readonly _snapshot = signal<AccountsSnapshot | null>(null);
  private readonly _error = signal<DomainError | null>(null);
  private readonly _loading = signal(false);

  /** Para descartar respuestas viejas si se superponen dos cargas. */
  private requestId = 0;
  private pendingSince: number | null = null;
  private refreshScheduled = false;

  readonly accounts = computed(() => this._snapshot()?.accounts ?? []);
  readonly error = this._error.asReadonly();
  /** Ids de las patas pendientes. Cuando una desaparece, se liquidó: el listado de movimientos lo usa para recargarse. */
  readonly pendingLegIds = computed(() => new Set(this._snapshot()?.pendingLegs.map((leg) => leg.id) ?? []));
  /** Refrescando con datos ya visibles: la pantalla no vuelve al estado de carga. */
  readonly refreshing = computed(() => this._loading() && this._snapshot() !== null);
  readonly status = computed<AccountsStatus>(() => {
    const snapshot = this._snapshot();
    if (snapshot) return snapshot.accounts.length > 0 ? 'ready' : 'empty';
    return this._error() ? 'error' : 'loading';
  });

  constructor() {
    const document = inject(DOCUMENT);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this._snapshot()) void this.load();
    });
  }

  async load(): Promise<void> {
    const id = ++this.requestId;
    this._loading.set(true);
    const result = await this.listAccounts.execute();
    if (id !== this.requestId) return;
    this._loading.set(false);

    if (result.ok) {
      this._snapshot.set(result.value);
      this._error.set(null);
      this.refreshWhilePending(result.value);
    } else {
      this._error.set(result.error);
    }
  }

  /** El disponible de una cuenta propia, o `null` si no está cargada. */
  availableOf(accountId: string): Money | null {
    return this.accounts().find((a) => a.account.id === accountId)?.balance.available ?? null;
  }

  /**
   * Suma patas pendientes recién creadas (la del `POST /transfers`), para que el disponible baje de inmediato
   * sin esperar al próximo refresco. No es optimista: la transferencia ya existe en la API.
   */
  addPending(legs: readonly PendingLeg[]): void {
    const snapshot = this._snapshot();
    if (!snapshot) return;
    const pendingLegs = mergePending(snapshot.pendingLegs, legs);
    const next: AccountsSnapshot = {
      pendingLegs,
      accounts: snapshot.accounts.map(({ account }) => ({
        account,
        balance: summarizeBalance(account.id, account.ledger, pendingLegs),
      })),
    };
    this._snapshot.set(next);
    this.refreshWhilePending(next);
  }

  private refreshWhilePending(snapshot: AccountsSnapshot): void {
    if (snapshot.pendingLegs.length === 0) {
      this.pendingSince = null;
      return;
    }
    const now = this.scheduler.now();
    this.pendingSince ??= now;
    if (now - this.pendingSince >= PENDING_REFRESH_LIMIT_MS || this.refreshScheduled) return;

    this.refreshScheduled = true;
    void this.scheduler.wait(PENDING_REFRESH_INTERVAL_MS).then(() => {
      this.refreshScheduled = false;
      void this.load();
    });
  }
}
