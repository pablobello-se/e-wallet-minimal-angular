/**
 * Errores de dominio: lo que salió mal **después** de llamar a la API.
 *
 * La API devuelve errores con formatos inconsistentes (`{ errors: [...] }`, `{ error }`, HTML en los 500).
 * Un único `mapApiError`, en la infraestructura, los traduce a esta unión. Del adapter para adentro nadie
 * ve un status HTTP ni un body de la API. Los mensajes al usuario los arma la UI a partir del `kind`.
 *
 * No confundir con las violaciones de `transfer-policy.ts`, que la app detecta **antes** de enviar.
 */

export type NotFoundResource = 'account' | 'source-account' | 'destination-account' | 'transaction' | 'transfer';

export type DomainError =
  /** 400 de validación. `fields` son los campos que la API rechazó; vacío si no corresponde a un campo. */
  | { readonly kind: 'validation'; readonly fields: readonly string[] }
  /** 422: la API rechazó la transferencia por fondos. Garantiza que no se creó. */
  | { readonly kind: 'insufficient-funds' }
  | { readonly kind: 'not-found'; readonly resource: NotFoundResource }
  /** 401: sesión inválida. */
  | { readonly kind: 'unauthorized' }
  /** 400 "Cannot transfer to the same account". */
  | { readonly kind: 'same-account' }
  /** 400 "Transfers cannot be edited". */
  | { readonly kind: 'not-editable' }
  /** Sin respuesta: error de red o timeout. */
  | { readonly kind: 'network' }
  /** 5xx o una respuesta que no se pudo interpretar. */
  | { readonly kind: 'unexpected' };

/**
 * Resultado de un envío (`POST`). Además de aceptado y rechazado hay un tercer resultado, **desconocido**:
 * si el `POST` no responde, no hay forma de saber si se ejecutó (la API no es idempotente).
 * La UI lo comunica así: "No pudimos confirmar si la operación se realizó. Revisá tus movimientos antes de
 * volver a intentar."
 */
export type SendOutcome<T> =
  | { readonly kind: 'accepted'; readonly value: T }
  | { readonly kind: 'rejected'; readonly error: DomainError }
  | { readonly kind: 'unknown' };

/**
 * Clasifica un error de un envío.
 * - Una respuesta 4xx es un rechazo definitivo: la operación no se creó.
 * - Un error de red o un 5xx es desconocido: el servidor pudo haber creado la operación antes de fallar.
 */
export function sendOutcomeFromError(error: DomainError): SendOutcome<never> {
  return error.kind === 'network' || error.kind === 'unexpected' ? { kind: 'unknown' } : { kind: 'rejected', error };
}

/**
 * Si la UI ofrece "Reintentar".
 * - En lecturas, solo ante errores transitorios (red, 5xx): reintentar los demás no cambia el resultado.
 * - En envíos, nunca: reintentar algo que pudo ejecutarse lo duplicaría. Un 422 sí permite volver a enviar,
 *   pero como una acción nueva del usuario con el formulario corregido, no como "Reintentar".
 */
export function offersRetry(error: DomainError, operation: 'read' | 'write'): boolean {
  if (operation === 'write') return false;
  return error.kind === 'network' || error.kind === 'unexpected';
}
