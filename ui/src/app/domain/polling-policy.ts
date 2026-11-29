/**
 * Política de seguimiento de una transferencia: ambigüedad 2 de la consigna (`pending` → `completed`).
 *
 * La API crea la transferencia en `pending` y la liquida sola con un `setTimeout`, sin avisar. La app
 * consulta `GET /transfers/:id` hasta conocer el estado real. Esta función decide, después de cada consulta,
 * qué hacer: esperar y volver a consultar, terminar o dejar de consultar.
 *
 * Es pura: no tiene timers ni hace requests. El caso de uso `TrackTransfer` la llama en un loop y espera
 * con el port `Scheduler`, que en los tests se reemplaza por un reloj falso.
 *
 * El intervalo no depende del 1,5 s de la API: si el backend tarda más, la política sigue siendo válida.
 */

/** Estados que la API define para una transferencia. `failed` existe en el schema aunque hoy no se emite. */
export type TransferStatus = 'pending' | 'completed' | 'failed';

/**
 * Lo que se sabe después de una consulta: el estado que devolvió la API, o `unknown` si la consulta falló
 * (error de red, timeout). Un error de red no significa que la transferencia falló.
 */
export type PollObservation = TransferStatus | 'unknown';

export type PollStep =
  | { readonly action: 'wait'; readonly delayMs: number }
  | { readonly action: 'done'; readonly status: 'completed' | 'failed' }
  /**
   * Se agotó el tiempo sin un estado final. No es un error: la transferencia fue aceptada y se está
   * procesando. Nunca se ofrece "Reintentar": reintentar algo que se ejecutó la duplicaría.
   */
  | { readonly action: 'gave-up' };

export interface PollingConfig {
  readonly intervalMs: number;
  readonly timeoutMs: number;
}

export const POLLING_DEFAULTS: PollingConfig = { intervalMs: 500, timeoutMs: 15000 };

/**
 * Decide el próximo paso a partir de la última observación y del tiempo transcurrido desde el envío.
 * - Un estado final (`completed`, `failed`) termina siempre, aunque se haya pasado el límite.
 * - `pending` o `unknown` esperan el intervalo, hasta el límite.
 * - La última espera se acorta para consultar justo en el límite, no después.
 */
export function nextPollStep(
  observation: PollObservation,
  elapsedMs: number,
  config: PollingConfig = POLLING_DEFAULTS,
): PollStep {
  if (elapsedMs < 0) {
    throw new RangeError(`El tiempo transcurrido no puede ser negativo: ${elapsedMs}`);
  }
  // Con intervalo y límite positivos, cada espera hace avanzar el tiempo y el límite siempre se alcanza:
  // es lo que garantiza que el loop de `TrackTransfer` termine.
  if (config.intervalMs <= 0 || config.timeoutMs <= 0) {
    throw new RangeError(`Intervalo y límite deben ser positivos: ${config.intervalMs} / ${config.timeoutMs}`);
  }

  if (observation === 'completed' || observation === 'failed') {
    return { action: 'done', status: observation };
  }

  const remainingMs = config.timeoutMs - elapsedMs;
  if (remainingMs <= 0) {
    return { action: 'gave-up' };
  }

  return { action: 'wait', delayMs: Math.min(config.intervalMs, remainingMs) };
}
