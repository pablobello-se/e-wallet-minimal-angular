import { FakeScheduler, FakeTransfersRepository } from '../testing/fakes';
import { TrackTransfer } from './track-transfer';

describe('TrackTransfer', () => {
  let transfers: FakeTransfersRepository;
  let scheduler: FakeScheduler;
  let useCase: TrackTransfer;

  beforeEach(() => {
    transfers = new FakeTransfersRepository();
    scheduler = new FakeScheduler();
    useCase = new TrackTransfer(transfers, scheduler);
  });

  it('consulta hasta que la transferencia se completa', async () => {
    transfers.statuses = ['pending', 'pending', 'completed'];

    expect(await useCase.execute('transfer-1')).toEqual({ kind: 'completed' });
    expect(transfers.getCalls).toBe(3);
    expect(scheduler.waits).toEqual([500, 500, 500]);
  });

  it('informa un rechazo (failed)', async () => {
    transfers.statuses = ['failed'];

    expect(await useCase.execute('transfer-1')).toEqual({ kind: 'failed' });
  });

  it('un error de red no corta el seguimiento: sigue consultando', async () => {
    transfers.statuses = [{ kind: 'network' }, { kind: 'unexpected' }, 'completed'];

    expect(await useCase.execute('transfer-1')).toEqual({ kind: 'completed' });
    expect(transfers.getCalls).toBe(3);
  });

  it('se agota a los 15 s sin estado final, sin esperas reales', async () => {
    // Siempre pending.
    expect(await useCase.execute('transfer-1')).toEqual({ kind: 'gave-up' });
    expect(scheduler.time).toBe(15000);
    expect(transfers.getCalls).toBe(30);
  });

  it('se detiene si se cancela (el usuario se fue de la pantalla)', async () => {
    const controller = new AbortController();
    transfers.statuses = ['pending'];
    controller.abort();

    expect(await useCase.execute('transfer-1', controller.signal)).toEqual({ kind: 'aborted' });
    expect(transfers.getCalls).toBe(0);
  });

  it('se detiene ante una sesión inválida: el interceptor ya redirige al login', async () => {
    transfers.statuses = [{ kind: 'unauthorized' }];

    expect(await useCase.execute('transfer-1')).toEqual({ kind: 'aborted' });
  });
});
