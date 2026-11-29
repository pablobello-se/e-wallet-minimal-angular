import { DomainError, SendOutcome } from '../../domain/errors';
import { toDomainError } from '../ports/operation-failed';

/**
 * Resultado de un caso de uso de lectura. Los casos de uso no lanzan excepciones: devuelven el error
 * como dato, así el store decide qué mostrar sin `try/catch`.
 */
export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: DomainError };

/**
 * Resultado de un envío:
 * - `invalid`: no se envió porque el borrador viola una regla (se muestran por campo);
 * - `busy`: no se envió porque ya hay un envío en curso (single-flight);
 * - `accepted` / `rejected` / `unknown`: lo que pasó con el envío (ver `SendOutcome`).
 */
export type SubmitResult<T, V> =
  | { readonly kind: 'invalid'; readonly violations: readonly V[] }
  | { readonly kind: 'busy' }
  | SendOutcome<T>;

export async function attempt<T>(operation: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await operation() };
  } catch (reason) {
    return { ok: false, error: toDomainError(reason) };
  }
}
