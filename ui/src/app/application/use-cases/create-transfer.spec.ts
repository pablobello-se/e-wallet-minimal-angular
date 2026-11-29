import { money } from '../../domain/money';
import { Transaction } from '../../domain/transaction';
import { TransferDraft } from '../../domain/transfer-policy';
import { TransferSnapshot } from '../ports/transfers-repository';
import { Deferred, fail, FakeAccountDirectory, FakeTransfersRepository } from '../testing/fakes';
import { CreateTransfer } from './create-transfer';

const ars = (minor: number) => money(minor, 'ARS');

const draft = (overrides: Partial<TransferDraft> = {}): TransferDraft => ({
  from: { accountId: 'acc-ars', currency: 'ARS' },
  to: { kind: 'external', accountId: 'acc-ana', currency: 'ARS', currencySource: 'declared' },
  amount: ars(10000),
  description: '',
  ...overrides,
});

const leg = (direction: 'in' | 'out', accountId: string, currency: 'ARS' | 'USD'): Transaction => ({
  id: `transfer-1-${direction}`,
  accountId,
  type: 'transfer',
  direction,
  amount: money(10000, currency),
  category: 'transfer',
  description: '',
  status: 'pending',
  counterpartAccountId: null,
  transferId: 'transfer-1',
  createdAt: new Date('2026-11-29T12:00:00Z'),
});

describe('CreateTransfer', () => {
  let transfers: FakeTransfersRepository;
  let directory: FakeAccountDirectory;
  let useCase: CreateTransfer;

  beforeEach(() => {
    transfers = new FakeTransfersRepository();
    directory = new FakeAccountDirectory();
    useCase = new CreateTransfer(transfers, directory);
  });

  const accept = (toCurrency: 'ARS' | 'USD' = 'ARS') =>
    transfers.next.resolve({
      id: 'transfer-1',
      status: 'pending',
      from: leg('out', 'acc-ars', 'ARS'),
      to: leg('in', 'acc-ana', toCurrency),
    });

  it('si el borrador no es válido, no envía nada', async () => {
    const result = await useCase.execute(draft({ amount: ars(200000) }), ars(100000));

    expect(result.kind).toBe('invalid');
    expect(transfers.created.length).toBe(0);
  });

  it('single-flight: dos envíos seguidos generan un solo POST', async () => {
    const first = useCase.execute(draft(), ars(100000));
    const second = await useCase.execute(draft(), ars(100000));

    expect(second).toEqual({ kind: 'busy' });

    accept();
    expect((await first).kind).toBe('accepted');
    expect(transfers.created.length).toBe(1);
  });

  it('terminado un envío, se puede hacer otro', async () => {
    const first = useCase.execute(draft(), ars(100000));
    accept();
    await first;

    transfers.next = new Deferred<TransferSnapshot>();
    const second = useCase.execute(draft(), ars(100000));
    accept();

    expect((await second).kind).toBe('accepted');
    expect(transfers.created.length).toBe(2);
  });

  it('manda el monto y las cuentas del borrador', async () => {
    const result = useCase.execute(draft({ description: 'Alquiler' }), ars(100000));
    accept();
    await result;

    expect(transfers.created[0]).toEqual({
      fromAccountId: 'acc-ars',
      toAccountId: 'acc-ana',
      amount: ars(10000),
      description: 'Alquiler',
    });
  });

  it('aceptada sin incidente si la pata destino llegó en la misma moneda', async () => {
    const result = useCase.execute(draft(), ars(100000));
    accept('ARS');

    const outcome = await result;
    expect(outcome.kind === 'accepted' && outcome.value.currencyIncident).toBe(false);
  });

  it('aceptada con incidente si la pata destino llegó en otra moneda (la moneda declarada era incorrecta)', async () => {
    const result = useCase.execute(draft(), ars(100000));
    accept('USD');

    const outcome = await result;
    expect(outcome.kind === 'accepted' && outcome.value.currencyIncident).toBe(true);
  });

  it('un 422 es un rechazo definitivo', async () => {
    const result = useCase.execute(draft(), ars(100000));
    transfers.next.reject(fail({ kind: 'insufficient-funds' }));

    expect(await result).toEqual({ kind: 'rejected', error: { kind: 'insufficient-funds' } });
  });

  it('un error de red es un resultado desconocido, no un rechazo', async () => {
    const result = useCase.execute(draft(), ars(100000));
    transfers.next.reject(fail({ kind: 'network' }));

    expect(await result).toEqual({ kind: 'unknown' });
  });

  it('si la moneda del destino se puede verificar, usa la verificada en lugar de la declarada', async () => {
    directory.currencies.set('acc-ana', 'USD');

    const result = await useCase.execute(draft(), ars(100000));

    expect(result.kind).toBe('invalid');
    expect(result.kind === 'invalid' && result.violations[0]).toEqual({
      code: 'currency-mismatch',
      from: 'ARS',
      to: 'USD',
      source: 'verified',
    });
    expect(transfers.created.length).toBe(0);
  });
});
