import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { Scheduler } from '../../application/ports/scheduler';
import { Deferred, fail, FakeAccountsRepository, FakeTransactionsRepository } from '../../application/testing/fakes';
import { CreateTransaction } from '../../application/use-cases/create-transaction';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { ListTransactions } from '../../application/use-cases/list-transactions';
import { UpdateTransactionMetadata } from '../../application/use-cases/update-transaction-metadata';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { AccountsStore } from '../accounts/accounts.store';
import { TransactionFormDialog, TransactionFormResult } from './transaction-form-dialog';

const ars = (minor: number) => money(minor, 'ARS');
const NBSP = ' ';

const created: Transaction = {
  id: 'txn-9',
  accountId: 'acc-1',
  type: 'expense',
  direction: null,
  amount: ars(123450),
  category: 'other',
  description: 'Super',
  status: 'completed',
  counterpartAccountId: null,
  transferId: null,
  createdAt: new Date('2026-11-29T12:00:00Z'),
};

describe('TransactionFormDialog', () => {
  let accounts: FakeAccountsRepository;
  let transactions: FakeTransactionsRepository;
  let close: jasmine.Spy<(result?: TransactionFormResult) => void>;

  const render = async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ListAccounts, useValue: new ListAccounts(accounts, transactions) },
        { provide: ListTransactions, useValue: new ListTransactions(transactions) },
        { provide: CreateTransaction, useValue: new CreateTransaction(transactions) },
        { provide: UpdateTransactionMetadata, useValue: new UpdateTransactionMetadata(transactions) },
        { provide: Scheduler, useValue: { wait: () => new Promise(() => {}), now: () => 0 } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { accountId: 'acc-1' } },
      ],
    });
    await TestBed.inject(AccountsStore).load();
    const fixture = TestBed.createComponent(TransactionFormDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const type = async (selector: string, value: string) => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
      return input;
    };
    const submit = () => (el.querySelector('button[type=submit]') as HTMLButtonElement).click();

    return { el, settle, type, submit };
  };

  beforeEach(() => {
    accounts = new FakeAccountsRepository();
    transactions = new FakeTransactionsRepository();
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(150000) }];
    close = jasmine.createSpy('close');
  });

  it('muestra cómo se interpretó el monto, antes de enviar', async () => {
    accounts.accounts = [{ id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(5000000) }];
    const { el, type } = await render();

    await type('input[name=amount]', '10.050');

    expect(el.querySelector('.amount-hint')?.textContent).toContain(`$${NBSP}10.050,00`);
  });

  it('un formato inválido se marca recién al salir del campo', async () => {
    const { el, type, settle } = await render();

    const input = await type('input[name=amount]', '10,5,5');
    expect(el.querySelector('.field-error')).toBe(null);

    input.dispatchEvent(new Event('blur'));
    await settle();

    expect(el.querySelector('.field-error')?.textContent).toContain('Usá el formato 1.234,56.');
  });

  it('un gasto mayor al disponible no se envía, y el mensaje queda asociado al campo', async () => {
    const { el, type, submit, settle } = await render();

    const input = await type('input[name=amount]', '1.500,01');
    submit();
    await settle();

    const error = el.querySelector('.field-error')!;
    expect(error.textContent).toContain(`Supera tu disponible de $${NBSP}1.500,00.`);
    expect(input.getAttribute('aria-describedby')).toContain(error.id);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(transactions.created).toEqual([]);
  });

  it('el error de fondos se mantiene mientras se sigue escribiendo', async () => {
    const { el, type } = await render();

    await type('input[name=amount]', '1.600');
    const input = await type('input[name=amount]', '1.600,5');

    expect(el.querySelector('.field-error')?.textContent).toContain('Supera tu disponible');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('un ingreso no revisa fondos', async () => {
    const { el, type } = await render();
    const income = [...el.querySelectorAll('mat-button-toggle button')].find((b) => b.textContent?.includes('Ingreso'));
    (income as HTMLButtonElement).click();

    await type('input[name=amount]', '9.000');

    expect(el.querySelector('.field-error')).toBe(null);
  });

  it('envía el movimiento y cierra', async () => {
    const { type, submit, settle } = await render();
    transactions.next = new Deferred<Transaction>();

    await type('input[name=amount]', '1.234,5');
    await type('textarea[name=description]', 'Super');
    submit();
    transactions.next.resolve(created);
    await settle();

    expect(transactions.created).toEqual([
      { accountId: 'acc-1', type: 'expense', amount: ars(123450), category: 'other', description: 'Super' },
    ]);
    expect(close).toHaveBeenCalledWith('created');
  });

  it('un doble click genera un solo envío', async () => {
    const { type, submit, settle } = await render();
    transactions.next = new Deferred<Transaction>();

    await type('input[name=amount]', '100');
    submit();
    submit();
    transactions.next.resolve(created);
    await settle();

    expect(transactions.created.length).toBe(1);
  });

  it('si la API lo rechaza, muestra el error y no cierra', async () => {
    const { el, type, submit, settle } = await render();
    transactions.next = new Deferred<Transaction>();

    await type('input[name=amount]', '100');
    submit();
    transactions.next.reject(fail({ kind: 'not-found', resource: 'account' }));
    await settle();

    expect(el.querySelector('[role=alert]')?.textContent).toContain('La cuenta no existe.');
    expect(close).not.toHaveBeenCalled();
  });

  it('sin respuesta, cierra avisando que no se sabe si se registró', async () => {
    const { type, submit, settle } = await render();
    transactions.next = new Deferred<Transaction>();

    await type('input[name=amount]', '100');
    submit();
    transactions.next.reject(fail({ kind: 'network' }));
    await settle();

    expect(close).toHaveBeenCalledWith('unknown');
  });
});
