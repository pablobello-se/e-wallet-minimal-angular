import { nextPollStep, PollingConfig, PollObservation, POLLING_DEFAULTS } from '../../domain/polling-policy';
import { toDomainError } from '../ports/operation-failed';
import { Scheduler } from '../ports/scheduler';
import { TransfersRepository } from '../ports/transfers-repository';

/**
 * - `completed` / `failed`: estado final real.
 * - `gave-up`: se agotó el tiempo; la transferencia fue aceptada y se está procesando. No es un error.
 * - `aborted`: se dejó de seguir (el usuario se fue de la pantalla, o la sesión dejó de ser válida).
 */
export type TrackResult = { readonly kind: 'completed' | 'failed' | 'gave-up' | 'aborted' };

/**
 * Sigue una transferencia hasta conocer su estado real (ambigüedad 2). Las decisiones las toma
 * `nextPollStep`, del dominio; este caso de uso solo ejecuta el loop: esperar, consultar, repetir.
 */
export class TrackTransfer {
  constructor(
    private readonly transfers: TransfersRepository,
    private readonly scheduler: Scheduler,
    private readonly config: PollingConfig = POLLING_DEFAULTS,
  ) {}

  async execute(transferId: string, signal?: AbortSignal): Promise<TrackResult> {
    const start = this.scheduler.now();
    // Recién creada, la transferencia está pending.
    let observation: PollObservation = 'pending';

    for (;;) {
      const step = nextPollStep(observation, this.scheduler.now() - start, this.config);
      if (step.action === 'done') return { kind: step.status };
      if (step.action === 'gave-up') return { kind: 'gave-up' };

      if (signal?.aborted) return { kind: 'aborted' };
      await this.scheduler.wait(step.delayMs);
      if (signal?.aborted) return { kind: 'aborted' };

      try {
        observation = (await this.transfers.get(transferId)).status;
      } catch (reason) {
        // Sin sesión no tiene sentido seguir: el interceptor ya redirige al login.
        if (toDomainError(reason).kind === 'unauthorized') return { kind: 'aborted' };
        // Un error de red no significa que la transferencia falló.
        observation = 'unknown';
      }
    }
  }
}
