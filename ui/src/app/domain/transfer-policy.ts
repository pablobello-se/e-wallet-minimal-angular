/**
 * Reglas de una operación de dinero antes de enviarla: transferencias, ingresos y gastos.
 *
 * Encapsula dos de las tres ambigüedades de la consigna:
 * - Multimoneda (1): se bloquea toda transferencia entre monedas distintas. La API no convierte:
 *   registra el mismo `amount` en cada pata, cada una con la moneda de su correspondiente cuenta.
 * - Fondos insuficientes (3): una única regla de fondos, contra el saldo disponible (ver balance.ts),
 *   para transferencias y gastos.
 *
 * Las funciones devuelven violaciones como datos. Los mensajes al usuario los arma la UI.
 */

import { compare, Currency, isNegative, Money } from './money';

/** Límite de la API para `description` en movimientos y transferencias. */
export const MAX_DESCRIPTION_LENGTH = 500;

/** Ventana para avisar de una posible transferencia duplicada. */
export const POSSIBLE_DUPLICATE_WINDOW_MS = 2 * 60 * 1000;

export interface SourceAccount {
  readonly accountId: string;
  readonly currency: Currency;
}

/**
 * Destino de una transferencia.
 * - `own`: cuenta propia; la moneda se conoce.
 * - `external`: cuenta de otro usuario. La API no permite conocer su moneda, así que hoy es la que
 *   declara el usuario (`declared`). Si el backend agrega una búsqueda de destinatario, pasa a ser `verified`.
 */
export type TransferTarget =
  | { readonly kind: 'own'; readonly accountId: string; readonly currency: Currency }
  | {
      readonly kind: 'external';
      readonly accountId: string;
      readonly currency: Currency;
      readonly currencySource: 'declared' | 'verified';
    };

export interface TransferDraft {
  readonly from: SourceAccount;
  readonly to: TransferTarget;
  /** En la moneda de la cuenta de origen. */
  readonly amount: Money;
  readonly description: string;
}

export interface TransactionDraft {
  readonly type: 'income' | 'expense';
  /** En la moneda de la cuenta. */
  readonly amount: Money;
  readonly description: string;
}

export type Violation =
  | { readonly code: 'same-account' }
  | { readonly code: 'amount-not-positive' }
  | {
      readonly code: 'currency-mismatch';
      readonly from: Currency;
      readonly to: Currency;
      readonly source: 'own' | 'declared' | 'verified';
    }
  | { readonly code: 'insufficient-funds'; readonly available: Money; readonly requested: Money }
  | { readonly code: 'negative-balance'; readonly available: Money }
  | { readonly code: 'description-too-long'; readonly max: number };

export type FundsViolation = Extract<Violation, { code: 'insufficient-funds' | 'negative-balance' }>;

/**
 * Regla de fondos única, para transferencias y gastos.
 * - Un monto igual al disponible se permite: es la misma regla que aplica la API (`amount > balance`).
 * - Con disponible negativo (algo ocurrido fuera de la app) se bloquea todo débito, con un motivo propio.
 */
export function checkFunds(requested: Money, available: Money): FundsViolation | null {
  if (isNegative(available)) {
    return { code: 'negative-balance', available };
  }
  if (compare(requested, available) > 0) {
    return { code: 'insufficient-funds', available, requested };
  }
  return null;
}

function checkAmountPositive(amount: Money): Violation | null {
  return amount.minor > 0 ? null : { code: 'amount-not-positive' };
}

function checkDescription(description: string): Violation | null {
  return description.length > MAX_DESCRIPTION_LENGTH
    ? { code: 'description-too-long', max: MAX_DESCRIPTION_LENGTH }
    : null;
}

function checkCurrency(from: SourceAccount, to: TransferTarget): Violation | null {
  if (from.currency === to.currency) return null;
  return {
    code: 'currency-mismatch',
    from: from.currency,
    to: to.currency,
    source: to.kind === 'own' ? 'own' : to.currencySource,
  };
}

function compact(violations: (Violation | null)[]): Violation[] {
  return violations.filter((v): v is Violation => v !== null);
}

/**
 * Valida una transferencia contra el disponible de la cuenta de origen.
 * Devuelve todas las violaciones juntas (lista vacía = válida), para mostrarlas por campo.
 * Si las monedas no coinciden, no se evalúan fondos: el bloqueo por moneda ya impide el envío.
 */
export function validateTransfer(draft: TransferDraft, available: Money): Violation[] {
  const currency = checkCurrency(draft.from, draft.to);
  return compact([
    draft.from.accountId === draft.to.accountId ? { code: 'same-account' } : null,
    checkAmountPositive(draft.amount),
    currency,
    currency ? null : checkFunds(draft.amount, available),
    checkDescription(draft.description),
  ]);
}

/**
 * Valida un ingreso o un gasto.
 * La API no valida fondos en `POST /transactions`; la app sí, en los gastos: en una billetera no tiene
 * sentido gastar plata que no tenés, y la regla de fondos es la misma que en las transferencias.
 */
export function validateTransaction(draft: TransactionDraft, available: Money): Violation[] {
  return compact([
    checkAmountPositive(draft.amount),
    draft.type === 'expense' ? checkFunds(draft.amount, available) : null,
    checkDescription(draft.description),
  ]);
}

/**
 * Detección después del envío, para transferencias hacia otro usuario.
 * La respuesta del `POST /transfers` trae la pata destino con la moneda real de su cuenta.
 * Si no coincide con la de origen, la moneda declarada era incorrecta y la transferencia quedó mal registrada.
 * No se puede revertir: la API no tiene endpoint para eso. Se informa como incidente.
 */
export function hasCurrencyIncident(sent: Currency, received: Currency): boolean {
  return sent !== received;
}

export interface RecentTransfer {
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly amount: Money;
  readonly createdAt: Date;
}

/**
 * Aviso de posible duplicado: misma cuenta de origen, mismo destino y mismo monto en los últimos 2 minutos.
 * A diferencia de la multimoneda, acá advertir es correcto: un duplicado puede ser legítimo y no corrompe datos.
 */
export function isPossibleDuplicate(
  draft: TransferDraft,
  recent: readonly RecentTransfer[],
  now: Date,
): boolean {
  return recent.some(
    (t) =>
      t.fromAccountId === draft.from.accountId &&
      t.toAccountId === draft.to.accountId &&
      t.amount.currency === draft.amount.currency &&
      t.amount.minor === draft.amount.minor &&
      now.getTime() - t.createdAt.getTime() <= POSSIBLE_DUPLICATE_WINDOW_MS,
  );
}
