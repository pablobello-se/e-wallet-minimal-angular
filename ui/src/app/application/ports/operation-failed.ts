import { DomainError } from '../../domain/errors';

/**
 * Error con el que un adapter rechaza la `Promise` de un port.
 * Lleva el error ya traducido a dominio: quien lo recibe nunca ve un status HTTP ni un body de la API.
 */
export class OperationFailed extends Error {
  constructor(readonly error: DomainError) {
    super(`La operación falló: ${error.kind}`);
    this.name = 'OperationFailed';
  }
}

/** Extrae el error de dominio de cualquier rechazo. Lo que no sea `OperationFailed` es un error inesperado. */
export function toDomainError(reason: unknown): DomainError {
  return reason instanceof OperationFailed ? reason.error : { kind: 'unexpected' };
}
