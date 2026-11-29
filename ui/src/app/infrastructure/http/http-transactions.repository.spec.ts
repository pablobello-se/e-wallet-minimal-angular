import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { OperationFailed } from '../../application/ports/operation-failed';
import { money } from '../../domain/money';
import { TransactionDto } from './dtos';
import { HttpTransactionsRepository } from './http-transactions.repository';

const BASE = 'http://localhost:3000';

const pendingLeg = (id: string): TransactionDto => ({
  id,
  accountId: 'acc-1',
  type: 'transfer',
  direction: 'out',
  amount: 100,
  currency: 'ARS',
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: 'acc-2',
  transferId: id.replace('-out', ''),
  createdAt: '2026-11-29T12:00:00.000Z',
});

describe('HttpTransactionsRepository', () => {
  let repo: HttpTransactionsRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpTransactionsRepository],
    });
    repo = TestBed.inject(HttpTransactionsRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('manda solo los filtros definidos y traduce la página a dominio', async () => {
    const result = repo.list({ accountId: 'acc-1', search: 'super', page: 2, pageSize: 10 });

    const req = http.expectOne((r) => r.url === `${BASE}/transactions`);
    expect(req.request.params.get('accountId')).toBe('acc-1');
    expect(req.request.params.get('search')).toBe('super');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('type')).toBe(null);
    req.flush({ transactions: [pendingLeg('t1-out')], pagination: { page: 2, pageSize: 10, total: 11 } });

    const page = await result;
    expect(page.total).toBe(11);
    expect(page.items[0].amount).toEqual(money(10000, 'ARS'));
  });

  it('listPending recorre todas las páginas y deduplica por id', async () => {
    const result = repo.listPending();

    const first = http.expectOne((r) => r.params.get('page') === '1');
    expect(first.request.params.get('status')).toBe('pending');
    expect(first.request.params.get('type')).toBe('transfer');
    expect(first.request.params.get('pageSize')).toBe('50');
    first.flush({
      transactions: Array.from({ length: 50 }, (_, i) => pendingLeg(`t${i}-out`)),
      pagination: { page: 1, pageSize: 50, total: 51 },
    });
    // Deja correr las promesas encadenadas hasta que el repositorio pida la página 2.
    await new Promise((resolve) => setTimeout(resolve));

    // La lista se corrió: la última de la página 1 vuelve a aparecer.
    const second = http.expectOne((r) => r.params.get('page') === '2');
    second.flush({ transactions: [pendingLeg('t49-out')], pagination: { page: 2, pageSize: 50, total: 51 } });

    const legs = await result;
    expect(legs.length).toBe(50);
  });

  it('un 404 de cuenta llega como error de dominio, sin status HTTP', async () => {
    const result = repo.list({ accountId: 'no-existe', page: 1, pageSize: 10 });

    http.expectOne(() => true).flush({ error: 'Account not found' }, { status: 404, statusText: 'Not Found' });

    await expectAsync(result).toBeRejectedWith(new OperationFailed({ kind: 'not-found', resource: 'account' }));
  });

  it('una respuesta con un valor desconocido es un error inesperado, no un dato mal interpretado', async () => {
    spyOn(console, 'error');
    const result = repo.list({ page: 1, pageSize: 10 });

    http.expectOne(() => true).flush({
      transactions: [{ ...pendingLeg('t1-out'), currency: 'BRL' }],
      pagination: { page: 1, pageSize: 10, total: 1 },
    });

    await expectAsync(result).toBeRejectedWith(new OperationFailed({ kind: 'unexpected' }));
  });

  it('el PATCH de edición manda solo categoría y descripción', async () => {
    const result = repo.updateMetadata('txn-1', { category: 'health' });

    const req = http.expectOne(`${BASE}/transactions/txn-1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ category: 'health' });
    req.flush({ transaction: { ...pendingLeg('txn-1'), type: 'expense', direction: null, category: 'health' } });

    expect((await result).category).toBe('health');
  });
});
