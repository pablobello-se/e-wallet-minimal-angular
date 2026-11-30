import { formatMoney, ParseMoneyError } from '../../domain/money';
import { Violation } from '../../domain/transfer-policy';

/** Mensaje para una regla violada del borrador (gasto o transferencia). Se muestra en el campo que corresponde. */
export function violationMessage(violation: Violation): string {
  switch (violation.code) {
    case 'amount-not-positive':
      return 'El monto tiene que ser mayor a cero.';
    case 'insufficient-funds':
      return `Supera tu disponible de ${formatMoney(violation.available)}.`;
    case 'negative-balance':
      return `Tu disponible es negativo (${formatMoney(violation.available)}): no se pueden hacer débitos en esta cuenta.`;
    case 'same-account':
      return 'Elegí una cuenta distinta de la de origen.';
    case 'currency-mismatch':
      return `La cuenta de origen es en ${violation.from} y la de destino en ${violation.to}: no se puede transferir entre monedas distintas.`;
    case 'description-too-long':
      return `La descripción puede tener hasta ${violation.max} caracteres.`;
  }
}

export function parseErrorMessage(error: ParseMoneyError): string {
  switch (error) {
    case 'empty':
      return 'Ingresá un monto.';
    case 'invalid-format':
      return 'Usá el formato 1.234,56.';
    case 'too-many-decimals':
      return 'Usá hasta dos decimales.';
    case 'too-large':
      return 'El monto es demasiado grande.';
  }
}
