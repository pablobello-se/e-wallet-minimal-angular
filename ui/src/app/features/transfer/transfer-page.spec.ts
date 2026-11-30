import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Scheduler } from '../../application/ports/scheduler';
import { TransferSnapshot } from '../../application/ports/transfers-repository';
import {
  fail,
  FakeAccountDirectory,
  FakeAccountsRepository,
  FakeTransactionsRepository,
  FakeTransfersRepository,
} from '../../application/testing/fakes';
import { CreateTransaction } from '../../application/use-cases/create-transaction';
import { CreateTransfer } from '../../application/use-cases/create-transfer';
import { ListAccounts } from '../../application/use-cases/list-accounts';
import { ListTransactions } from '../../application/use-cases/list-transactions';
import { TrackTransfer } from '../../application/use-cases/track-transfer';
import { UpdateTransactionMetadata } from '../../application/use-cases/update-transaction-metadata';
import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { TransferPage } from './transfer-page';

const ars = (minor: number) => money(minor, 'ARS');
const NBSP = ' ';

const outLeg: Transaction = {
  id: 'transfer-1-out',
  accountId: 'acc-1',
  type: 'transfer',
  direction: 'out',
  amount: ars(100000),
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: 'acc-2',
  transferId: 'transfer-1',
  createdAt: new Date('2026-11-29T12:00:00Z'),
};
const accepted: TransferSnapshot = { id: 'transfer-1', status: 'pending', from: outLeg, to: null };

describe('TransferPage', () => {
  let transfers: FakeTransfersRepository;
  let fixture: ComponentFixture<TransferPage>;
  let el: HTMLElement;

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  /** Los controles del formulario: elegir opciones de mat-select por el DOM es largo y no es lo que se prueba. */
  const form = () => (fixture.componentInstance as unknown as { form: { patchValue(v: object): void } }).form;

  const fill = async (value: object) => {
    form().patchValue(value);
    await settle();
  };

  const clickContinue = async () => {
    (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
    await settle();
  };

  const confirmDialog = () => document.querySelector('mat-dialog-container');

  const confirm = async () => {
    (document.querySelector('.confirm__submit') as HTMLButtonElement).click();
    await settle();
    await settle();
  };

  beforeEach(async () => {
    const accounts = new FakeAccountsRepository();
    const transactions = new FakeTransactionsRepository();
    transfers = new FakeTransfersRepository();
    accounts.accounts = [
      { id: 'acc-1', name: 'Cuenta Pesos', currency: 'ARS', ledger: ars(500000) },
      { id: 'acc-2', name: 'Ahorro', currency: 'ARS', ledger: ars(0) },
      { id: 'acc-3', name: 'Dólares', currency: 'USD', ledger: money(0, 'USD') },
    ];
    // Un reloj que nunca avanza: la transferencia queda "Procesando…" durante el test.
    const scheduler: Scheduler = { wait: () => new Promise(() => {}), now: () => 0 };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ListAccounts, useValue: new ListAccounts(accounts, transactions) },
        { provide: ListTransactions, useValue: new ListTransactions(transactions) },
        { provide: CreateTransaction, useValue: new CreateTransaction(transactions) },
        { provide: UpdateTransactionMetadata, useValue: new UpdateTransactionMetadata(transactions) },
        { provide: CreateTransfer, useValue: new CreateTransfer(transfers, new FakeAccountDirectory()) },
        { provide: TrackTransfer, useValue: new TrackTransfer(transfers, scheduler) },
        { provide: Scheduler, useValue: scheduler },
      ],
    });
    fixture = TestBed.createComponent(TransferPage);
    el = fixture.nativeElement as HTMLElement;
    await settle();
  });

  afterEach(() => {
    // El diálogo vive en el overlay, fuera del componente.
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));
  });

  it('las cuentas destino no incluyen la de origen', async () => {
    await fill({ from: 'acc-1' });

    (el.querySelector('.transfer__to-own .mat-mdc-select-trigger') as HTMLElement).click();
    await settle();

    const options = [...document.querySelectorAll('mat-option')].map((o) => o.textContent?.trim() ?? '');
    expect(options.some((o) => o.startsWith('Cuenta Pesos'))).toBe(false);
    expect(options.some((o) => o.startsWith('Ahorro'))).toBe(true);
  });

  it('entre monedas distintas se bloquea, en el campo destino', async () => {
    await fill({ from: 'acc-1', toOwn: 'acc-3', amount: '100' });

    expect(el.querySelector('.transfer__to-own mat-error')?.textContent).toContain('no se puede transferir entre monedas');
  });

  it('un monto mayor al disponible se bloquea en el cliente: no se abre la confirmación ni se envía', async () => {
    await fill({ from: 'acc-1', toOwn: 'acc-2', amount: '5.000,01' });

    await clickContinue();

    expect(el.querySelector('.transfer__amount mat-error')?.textContent).toContain(
      `Supera tu disponible de $${NBSP}5.000,00.`,
    );
    expect(confirmDialog()).toBe(null);
    expect(transfers.created).toEqual([]);
  });

  it('confirma con el disponible resultante, envía una sola vez y sigue el estado', async () => {
    await fill({ from: 'acc-1', toOwn: 'acc-2', amount: '1.000' });

    await clickContinue();
    expect(confirmDialog()?.textContent).toContain(`$${NBSP}4.000,00`);

    transfers.next.resolve(accepted);
    await confirm();

    expect(transfers.created.length).toBe(1);
    const status = el.querySelector('.transfer__status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent).toContain('Procesando…');
    expect(el.querySelector('button[type=submit]')).toBe(null);
  });

  it('una cuenta destino inexistente se marca en el campo destino', async () => {
    await fill({ from: 'acc-1', target: 'external', toExternal: 'acc-nadie', currency: 'ARS', amount: '100' });

    await clickContinue();
    transfers.next.reject(fail({ kind: 'not-found', resource: 'destination-account' }));
    await confirm();

    expect(el.querySelector('.transfer__to-external mat-error')?.textContent).toContain('La cuenta destino no existe.');
  });

  it('sin respuesta: avisa que el resultado es desconocido, sin reintentar', async () => {
    await fill({ from: 'acc-1', toOwn: 'acc-2', amount: '100' });

    await clickContinue();
    transfers.next.reject(fail({ kind: 'network' }));
    await confirm();

    expect(el.textContent).toContain('No sabemos si se realizó');
    expect(el.textContent).not.toContain('Reintentar');
    expect(transfers.created.length).toBe(1);
  });
});
