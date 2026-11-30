import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { Scheduler } from '../../application/ports/scheduler';
import { FakeAccountsRepository, FakeTransactionsRepository } from '../../application/testing/fakes';
import { CreateTransaction } from '../../application/use-cases/create-transaction';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { ListTransactions } from '../../application/use-cases/list-transactions';
import { UpdateTransactionMetadata } from '../../application/use-cases/update-transaction-metadata';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { SEARCH_DEBOUNCE_MS, TransactionsPage } from './transactions-page';

const ars = (minor: number) => money(minor, 'ARS');

const expense: Transaction = {
  id: 'txn-1',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: ars(100000),
  category: 'groceries',
  description: 'Super',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

const internalOut: Transaction = {
  ...expense,
  id: 'transfer-1-out',
  type: 'transfer',
  direction: 'out',
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: 'acc-2',
  transferId: 'transfer-1',
};

describe('TransactionsPage', () => {
  let accounts: FakeAccountsRepository;
  let transactions: FakeTransactionsRepository;

  const render = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'movimientos', component: TransactionsPage }]),
        { provide: ListAccounts, useValue: new ListAccounts(accounts, transactions) },
        { provide: ListTransactions, useValue: new ListTransactions(transactions) },
        { provide: CreateTransaction, useValue: new CreateTransaction(transactions) },
        { provide: UpdateTransactionMetadata, useValue: new UpdateTransactionMetadata(transactions) },
        // Un reloj que nunca avanza: sin refrescos automáticos de cuentas durante el test.
        { provide: Scheduler, useValue: { wait: () => new Promise(() => {}), now: () => 0 } },
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { harness, el: harness.routeNativeElement as HTMLElement, router: TestBed.inject(Router) };
  };

  beforeEach(() => {
    accounts = new FakeAccountsRepository();
    transactions = new FakeTransactionsRepository();
    accounts.accounts = [
      { id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(0) },
      { id: 'acc-2', name: 'Ahorro', currency: 'ARS', ledger: ars(0) },
    ];
  });

  it('toma los filtros de la URL', async () => {
    await render('/movimientos?accountId=acc-1&type=expense&page=2');

    expect(transactions.lastQuery).toEqual({ accountId: 'acc-1', type: 'expense', page: 2, pageSize: 10 });
  });

  it('muestra las filas, con el estado en proceso y "Entre tus cuentas"', async () => {
    transactions.page = { items: [expense, internalOut], page: 1, pageSize: 10, total: 2 };

    const { el } = await render('/movimientos');

    const rows = el.querySelectorAll('.movement');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Super');
    expect(rows[1].textContent).toContain('Entre tus cuentas');
    expect(rows[1].textContent).toContain('Hacia Ahorro');
    expect(rows[1].textContent).toContain('En proceso');
  });

  it('ofrece editar ingresos y gastos, pero no transferencias', async () => {
    transactions.page = { items: [expense, internalOut], page: 1, pageSize: 10, total: 2 };

    const { el } = await render('/movimientos');

    const rows = el.querySelectorAll('.movement');
    expect(rows[0].querySelector('.movement__edit')?.getAttribute('aria-label')).toBe('Editar Super');
    expect(rows[1].querySelector('.movement__edit')).toBe(null);
  });

  it('sin movimientos: "Todavía no tenés movimientos."', async () => {
    const { el } = await render('/movimientos');

    expect(el.textContent).toContain('Todavía no tenés movimientos.');
  });

  it('sin resultados con filtros: lo dice y ofrece limpiarlos', async () => {
    const { el, router, harness } = await render('/movimientos?search=nada&page=1');

    expect(el.textContent).toContain('No hay resultados para estos filtros.');

    (el.querySelector('.movements__clear') as HTMLButtonElement).click();
    await harness.fixture.whenStable();

    expect(router.url).toBe('/movimientos');
  });

  it('cambiar de página actualiza la URL', async () => {
    transactions.page = { items: [expense], page: 1, pageSize: 10, total: 25 };
    const { el, router, harness } = await render('/movimientos?type=expense');

    (el.querySelector('.mat-mdc-paginator-navigation-next') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    // El effect que carga con los filtros nuevos corre en la detección de cambios.
    harness.detectChanges();

    expect(router.url).toBe('/movimientos?type=expense&page=2');
    expect(transactions.lastQuery?.page).toBe(2);
  });

  it('la búsqueda espera a que se deje de escribir', async () => {
    const { el, router } = await render('/movimientos?page=3');
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    const input = el.querySelector('input[type=search]') as HTMLInputElement;

    jasmine.clock().install();
    try {
      input.value = 'sup';
      input.dispatchEvent(new Event('input'));
      jasmine.clock().tick(SEARCH_DEBOUNCE_MS - 1);
      input.value = 'super';
      input.dispatchEvent(new Event('input'));
      jasmine.clock().tick(SEARCH_DEBOUNCE_MS - 1);
      expect(navigate).not.toHaveBeenCalled();

      jasmine.clock().tick(1);
    } finally {
      jasmine.clock().uninstall();
    }

    expect(navigate).toHaveBeenCalledTimes(1);
    // Buscar vuelve a la página 1, y no llena el historial con cada búsqueda.
    expect(navigate.calls.mostRecent().args[1]).toEqual(
      jasmine.objectContaining({ queryParams: { search: 'super' }, replaceUrl: true }),
    );
  });
});
