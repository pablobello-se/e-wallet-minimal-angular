/**
 * Saldo disponible.
 *
 * La API calcula el saldo sumando solo movimientos `completed` y valida el 422 contra ese número,
 * sin descontar las transferencias `pending`. Eso permite un doble gasto (verificado: dos transferencias
 * de $500.000 desde $855.000 pasan las dos). Por eso la app valida contra el disponible, no contra el saldo.
 *
 *   disponible = saldo − transferencias salientes pendientes
 *
 * - Las entrantes pendientes no suman: es plata que todavía no llegó.
 * - Las `failed` no restan: no debitan. No llegan acá porque solo se pasan las `pending`.
 *
 * El orden de las consultas (primero pendientes, después saldos) es responsabilidad del caso de uso:
 * si una transferencia se liquida entre los dos requests, el disponible queda subestimado, que es el error
 * conservador.
 */

import { Money, subtract, add, zero } from './money';
import { Transaction } from './transaction';

/** Una pata de una transferencia en estado `pending`, en la moneda de su cuenta. */
export interface PendingLeg {
  readonly id: string;
  readonly accountId: string;
  readonly direction: 'in' | 'out';
  readonly amount: Money;
}

/** La pata pendiente de un movimiento, o `null` si el movimiento no es una pata de transferencia `pending`. */
export function pendingLegOf(transaction: Transaction): PendingLeg | null {
  if (transaction.type !== 'transfer' || transaction.status !== 'pending' || transaction.direction === null) {
    return null;
  }
  return {
    id: transaction.id,
    accountId: transaction.accountId,
    direction: transaction.direction,
    amount: transaction.amount,
  };
}

/** Las cuatro cifras del glosario de DECISIONS.md. */
export interface BalanceSummary {
  /** "Saldo": lo que devuelve la API (suma de movimientos completados). */
  readonly ledger: Money;
  /** "Disponible": lo que el usuario puede usar. Es el número principal. */
  readonly available: Money;
  /** "En proceso": transferencias salientes pendientes. */
  readonly outgoingPending: Money;
  /** "Por acreditar": transferencias entrantes pendientes. No suman al disponible. */
  readonly incomingPending: Money;
}

/**
 * Calcula las cifras de una cuenta a partir de su saldo y de las patas pendientes.
 * Recibe todas las pendientes del usuario y toma solo las de esta cuenta.
 * Una pata en otra moneda que la cuenta lanza `CurrencyMismatchError`: es un error de datos y no se suma en silencio.
 */
export function summarizeBalance(
  accountId: string,
  ledger: Money,
  pendingLegs: readonly PendingLeg[],
): BalanceSummary {
  let outgoingPending = zero(ledger.currency);
  let incomingPending = zero(ledger.currency);

  for (const leg of pendingLegs) {
    if (leg.accountId !== accountId) continue;
    if (leg.direction === 'out') {
      outgoingPending = add(outgoingPending, leg.amount);
    } else {
      incomingPending = add(incomingPending, leg.amount);
    }
  }

  return {
    ledger,
    available: subtract(ledger, outgoingPending),
    outgoingPending,
    incomingPending,
  };
}

/**
 * Suma patas nuevas a la lista de pendientes, sin duplicar por id.
 * Se usa con la pata de salida que devuelve el `POST /transfers`, para que el disponible cambie de inmediato
 * sin esperar al próximo refresco. No es optimista: la transferencia ya existe en la API.
 * El próximo refresco reemplaza la lista completa.
 */
export function mergePending(current: readonly PendingLeg[], added: readonly PendingLeg[]): PendingLeg[] {
  const known = new Set(current.map((leg) => leg.id));
  return [...current, ...added.filter((leg) => !known.has(leg.id))];
}
