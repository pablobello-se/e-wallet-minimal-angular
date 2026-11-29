import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { OperationFailed } from '../../application/ports/operation-failed';
import { money } from '../../domain/money';
import { HttpTransfersRepository } from './http-transfers.repository';

const BASE = 'http://localhost:3000';
const input = { fromAccountId: 'acc-1', toAccountId: 'acc-2', amount: money(123456, 'ARS'), description: 'Alquiler' };

describe('HttpTransfersRepository', () => {
  let repo: HttpTransfersRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpTransfersRepository],
    });
    repo = TestBed.inject(HttpTransfersRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('manda el monto como decimal y devuelve las dos patas', async () => {
    const result = repo.create(input);

    const req = http.expectOne(`${BASE}/transfers`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ fromAccountId: 'acc-1', toAccountId: 'acc-2', amount: 1234.56, description: 'Alquiler' });

    const leg = (direction: 'in' | 'out', accountId: string, currency: string) => ({
      id: `transfer-1-${direction}`,
      accountId,
      type: 'transfer',
      direction,
      amount: 1234.56,
      currency,
      category: 'transfer',
      description: 'Alquiler',
      status: 'pending',
      counterpartAccountId: direction === 'out' ? 'acc-2' : 'acc-1',
      transferId: 'transfer-1',
      createdAt: '2026-11-29T12:00:00.000Z',
    });
    req.flush(
      { transfer: { id: 'transfer-1', status: 'pending', from: leg('out', 'acc-1', 'ARS'), to: leg('in', 'acc-2', 'USD') } },
      { status: 201, statusText: 'Created' },
    );

    const snapshot = await result;
    expect(snapshot.status).toBe('pending');
    // La moneda real de la pata destino, para detectar un incidente de moneda.
    expect(snapshot.to?.amount.currency).toBe('USD');
  });

  it('un 422 es fondos insuficientes', async () => {
    const result = repo.create(input);

    http
      .expectOne(`${BASE}/transfers`)
      .flush({ error: 'Insufficient funds in source account' }, { status: 422, statusText: 'Unprocessable Entity' });

    await expectAsync(result).toBeRejectedWith(new OperationFailed({ kind: 'insufficient-funds' }));
  });

  it('sin respuesta es un error de red (y el caso de uso lo tratará como resultado desconocido)', async () => {
    const result = repo.create(input);

    http.expectOne(`${BASE}/transfers`).error(new ProgressEvent('error'));

    await expectAsync(result).toBeRejectedWith(new OperationFailed({ kind: 'network' }));
  });

  it('un 500 con HTML es inesperado', async () => {
    const result = repo.get('transfer-1');

    http
      .expectOne(`${BASE}/transfers/transfer-1`)
      .flush('<html>Internal Server Error</html>', { status: 500, statusText: 'Internal Server Error' });

    await expectAsync(result).toBeRejectedWith(new OperationFailed({ kind: 'unexpected' }));
  });
});
