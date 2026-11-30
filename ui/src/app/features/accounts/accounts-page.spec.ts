import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Scheduler } from '../../application/ports/scheduler';
import { FakeAccountsRepository, FakeScheduler, FakeTransactionsRepository } from '../../application/testing/fakes';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { AccountsPage } from './accounts-page';

const ars = (minor: number) => money(minor, 'ARS');
const NBSP = ' ';

const pendingOut: Transaction = {
  id: 'transfer-1-out',
  accountId: 'acc-1',
  type: 'transfer',
  direction: 'out',
  amount: ars(50000000),
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: 'acc-ana',
  transferId: 'transfer-1',
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

describe('AccountsPage', () => {
  let accounts: FakeAccountsRepository;
  let transactions: FakeTransactionsRepository;

  const render = async () => {
    await TestBed.configureTestingModule({
      imports: [AccountsPage],
      providers: [
        provideRouter([]),
        { provide: ListAccounts, useValue: new ListAccounts(accounts, transactions) },
        // Un reloj que nunca avanza: sin refrescos automáticos durante el test.
        { provide: Scheduler, useValue: { wait: () => new Promise(() => {}), now: () => 0 } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AccountsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    accounts = new FakeAccountsRepository();
    transactions = new FakeTransactionsRepository();
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(85500000) }];
  });

  it('muestra el disponible como número principal', async () => {
    const el = await render();

    expect(el.querySelector('.account__available')?.textContent?.trim()).toBe(`$${NBSP}855.000,00`);
    expect(el.querySelector('.account__detail')).toBe(null);
  });

  it('con una transferencia en proceso, baja el disponible y muestra saldo y en proceso', async () => {
    transactions.pending = [pendingOut];

    const el = await render();

    expect(el.querySelector('.account__available')?.textContent?.trim()).toBe(`$${NBSP}355.000,00`);
    // Normaliza los espacios del template, pero no el espacio duro que pone Intl.
    const detail = el.querySelector('.account__detail')?.textContent?.replace(/[ \n\t]+/g, ' ');
    expect(detail).toContain(`Saldo $${NBSP}855.000,00`);
    expect(detail).toContain(`En proceso $${NBSP}500.000,00`);
  });

  it('marca el saldo negativo', async () => {
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(-14500000) }];

    const el = await render();

    expect(el.querySelector('.account--negative')).not.toBe(null);
    expect(el.querySelector('.account__negative')?.textContent).toContain('Saldo negativo');
  });

  it('si falla la carga, muestra el error con "Reintentar"', async () => {
    accounts.error = { kind: 'network' };

    const el = await render();

    expect(el.querySelector('[role=alert]')?.textContent).toContain('Sin conexión');
    expect(el.querySelector('[role=alert] button')?.textContent).toContain('Reintentar');
  });

  it('sin cuentas, muestra el estado vacío', async () => {
    accounts.accounts = [];

    const el = await render();

    expect(el.textContent).toContain('Todavía no tenés cuentas.');
  });
});
