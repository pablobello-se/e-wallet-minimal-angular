import { Account } from '../../domain/account';
import { DomainError } from '../../domain/errors';
import { Currency, parseMoney } from '../../domain/money';
import { TransferDraft, TransferTarget, Violation } from '../../domain/transfer-policy';
import { errorMessage } from '../../shared/ui/error-message';
import { parseErrorMessage, violationMessage } from '../../shared/ui/violation-message';

/**
 * Traducción entre el formulario de transferencia y el borrador del dominio, sin Angular.
 * Las reglas (fondos, moneda, misma cuenta) son de `validateTransfer`; acá solo se decide en qué campo
 * se muestra cada error.
 */
export type TransferField = 'from' | 'to' | 'currency' | 'amount' | 'description';
export type FieldErrors = Partial<Record<TransferField, string>>;

export interface TransferFormValue {
  readonly fromAccountId: string | null;
  /** "Mis cuentas" u "Otra persona" (D8). */
  readonly target: 'own' | 'external';
  readonly toOwnAccountId: string | null;
  readonly toExternalId: string;
  /** Solo para "Otra persona": la API no deja conocer la moneda de una cuenta ajena. */
  readonly declaredCurrency: Currency | null;
  readonly amountText: string;
  readonly description: string;
}

export type DraftResult = { readonly ok: true; readonly draft: TransferDraft } | { readonly ok: false; readonly errors: FieldErrors };

/** Arma el borrador, o dice qué falta completar en cada campo. */
export function buildTransferDraft(value: TransferFormValue, accounts: readonly Account[]): DraftResult {
  const errors: FieldErrors = {};
  const from = accounts.find((a) => a.id === value.fromAccountId);
  if (!from) errors.from = 'Elegí la cuenta de origen.';

  let to: TransferTarget | null = null;
  if (value.target === 'own') {
    const own = accounts.find((a) => a.id === value.toOwnAccountId);
    if (own) to = { kind: 'own', accountId: own.id, currency: own.currency };
    else errors.to = 'Elegí la cuenta destino.';
  } else {
    const accountId = value.toExternalId.trim();
    if (!accountId) errors.to = 'Ingresá el número de cuenta destino.';
    if (!value.declaredCurrency) errors.currency = 'Elegí la moneda de la cuenta destino.';
    if (accountId && value.declaredCurrency) {
      to = { kind: 'external', accountId, currency: value.declaredCurrency, currencySource: 'declared' };
    }
  }

  // El monto se interpreta en la moneda de la cuenta de origen: sin origen, no se puede interpretar.
  const amount = from ? parseMoney(value.amountText, from.currency) : null;
  if (amount && !amount.ok) errors.amount = parseErrorMessage(amount.error);

  if (!from || !to || !amount?.ok) return { ok: false, errors };
  return {
    ok: true,
    draft: {
      from: { accountId: from.id, currency: from.currency },
      to,
      amount: amount.value,
      description: value.description.trim(),
    },
  };
}

function fieldOf(violation: Violation): TransferField {
  switch (violation.code) {
    case 'same-account':
      return 'to';
    case 'currency-mismatch':
      // Si la moneda la declaró el usuario, el error está en lo que eligió; si es una cuenta propia, en el destino.
      return violation.source === 'declared' ? 'currency' : 'to';
    case 'amount-not-positive':
    case 'insufficient-funds':
    case 'negative-balance':
      return 'amount';
    case 'description-too-long':
      return 'description';
  }
}

/** Las reglas violadas, una por campo. */
export function fieldErrors(violations: readonly Violation[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const violation of violations) {
    const field = fieldOf(violation);
    errors[field] ??= violationMessage(violation);
  }
  return errors;
}

const API_FIELDS: Record<string, TransferField> = {
  fromAccountId: 'from',
  toAccountId: 'to',
  amount: 'amount',
  description: 'description',
};

/** Dónde se muestra el rechazo de la API: en un campo, o como error general (`field: null`). */
export function rejectionError(error: DomainError): { field: TransferField | null; message: string } {
  switch (error.kind) {
    case 'insufficient-funds':
      return { field: 'amount', message: 'Fondos insuficientes. Actualizamos tu disponible.' };
    case 'same-account':
      return { field: 'to', message: errorMessage(error) };
    case 'not-found':
      if (error.resource === 'destination-account') return { field: 'to', message: errorMessage(error) };
      if (error.resource === 'source-account') return { field: 'from', message: errorMessage(error) };
      return { field: null, message: errorMessage(error) };
    case 'validation': {
      const field = error.fields.map((f) => API_FIELDS[f]).find((f) => f !== undefined);
      return { field: field ?? null, message: errorMessage(error) };
    }
    default:
      return { field: null, message: errorMessage(error) };
  }
}
