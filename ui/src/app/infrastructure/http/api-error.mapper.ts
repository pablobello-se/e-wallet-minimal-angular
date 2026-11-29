/**
 * Traduce cualquier error de la API a un error de dominio. Es el único lugar que conoce status HTTP y
 * formatos de error.
 *
 * La API devuelve formatos inconsistentes:
 * - 400 con `{ errors: [{ field, message }] }` (validación de campos) o con `{ error }`;
 * - 401, 404 y 422 con `{ error }`;
 * - 500 como HTML.
 *
 * El texto de la API nunca se muestra al usuario. Solo se usan algunos mensajes conocidos para distinguir
 * casos que comparten status (dos 400 distintos, origen o destino en un 404), porque la API no manda un código.
 * Si el texto cambia, el caso cae en el genérico del mismo status: nunca en uno equivocado.
 */

import { DomainError, NotFoundResource } from '../../domain/errors';

/** Qué request falló. Determina el recurso de un 404. */
export type ApiContext = 'auth' | 'accounts' | 'transactions' | 'transaction' | 'transfers' | 'transfer';

const NOT_FOUND_BY_CONTEXT: Record<ApiContext, NotFoundResource> = {
  auth: 'account',
  accounts: 'account',
  transactions: 'account',
  transaction: 'transaction',
  transfers: 'destination-account',
  transfer: 'transfer',
};

const KNOWN_MESSAGES = {
  sameAccount: 'Cannot transfer to the same account',
  notEditable: 'Transfers cannot be edited',
  sourceNotFound: 'Source account not found',
  destinationNotFound: 'Destination account not found',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function messageOf(body: unknown): string | null {
  return isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null;
}

function validationFields(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body['errors'])) return [];
  return body['errors']
    .filter(isRecord)
    .map((e) => e['field'])
    .filter((field): field is string => typeof field === 'string');
}

function mapBadRequest(body: unknown): DomainError {
  const message = messageOf(body);
  if (message === KNOWN_MESSAGES.sameAccount) return { kind: 'same-account' };
  if (message === KNOWN_MESSAGES.notEditable) return { kind: 'not-editable' };
  return { kind: 'validation', fields: validationFields(body) };
}

function mapNotFound(body: unknown, context: ApiContext): DomainError {
  const message = messageOf(body);
  if (context === 'transfers' && message === KNOWN_MESSAGES.sourceNotFound) {
    return { kind: 'not-found', resource: 'source-account' };
  }
  if (context === 'transfers' && message === KNOWN_MESSAGES.destinationNotFound) {
    return { kind: 'not-found', resource: 'destination-account' };
  }
  return { kind: 'not-found', resource: NOT_FOUND_BY_CONTEXT[context] };
}

/**
 * @param status status HTTP; 0 si no hubo respuesta (error de red, CORS, timeout).
 * @param body cuerpo de la respuesta, ya parseado si era JSON.
 */
export function mapApiError(status: number, body: unknown, context: ApiContext): DomainError {
  switch (status) {
    case 0:
      return { kind: 'network' };
    case 400:
      return mapBadRequest(body);
    case 401:
      return { kind: 'unauthorized' };
    case 404:
      return mapNotFound(body, context);
    case 422:
      return { kind: 'insufficient-funds' };
    default:
      return { kind: 'unexpected' };
  }
}
