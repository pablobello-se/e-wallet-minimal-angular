import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, Observable, timeout, TimeoutError } from 'rxjs';

import { OperationFailed } from '../../application/ports/operation-failed';
import { ApiContext, mapApiError } from './api-error.mapper';
import { MappingError } from './mappers';

/**
 * Sin un límite, un request colgado dejaría al usuario esperando para siempre. Un timeout cuenta como
 * error de red: en un envío, el resultado pasa a ser *desconocido* (ver `sendOutcomeFromError`).
 */
export const REQUEST_TIMEOUT_MS = 15000;

/**
 * Ejecuta un request y lo devuelve como `Promise` en términos de dominio. Es el único lugar donde los
 * adapters tocan RxJS y `HttpErrorResponse`:
 * - error HTTP → `mapApiError` → `OperationFailed`;
 * - timeout → `network`;
 * - respuesta con un valor desconocido (`MappingError`) → `unexpected`.
 *
 * Nunca reintenta: un `POST` repetido podría duplicar una operación.
 */
export async function call<TDto, T>(
  request$: Observable<TDto>,
  context: ApiContext,
  map: (dto: TDto) => T,
): Promise<T> {
  let dto: TDto;
  try {
    dto = await firstValueFrom(request$.pipe(timeout(REQUEST_TIMEOUT_MS)));
  } catch (error) {
    throw toOperationFailed(error, context);
  }

  try {
    return map(dto);
  } catch (error) {
    if (error instanceof MappingError) {
      console.error(error);
      throw new OperationFailed({ kind: 'unexpected' });
    }
    throw error;
  }
}

function toOperationFailed(error: unknown, context: ApiContext): OperationFailed {
  if (error instanceof HttpErrorResponse) {
    return new OperationFailed(mapApiError(error.status, error.error, context));
  }
  if (error instanceof TimeoutError) {
    return new OperationFailed({ kind: 'network' });
  }
  return new OperationFailed({ kind: 'unexpected' });
}
