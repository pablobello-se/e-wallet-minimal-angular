/**
 * Movimientos: ingresos, gastos y patas de transferencias.
 *
 * La API registra cada transferencia como dos movimientos de tipo `transfer`, uno por cuenta (sus dos patas):
 * `{transferId}-out` en la cuenta origen y `{transferId}-in` en la cuenta destino.
 */

import { Money } from './money';
import { TransferStatus } from './polling-policy';
import { MAX_DESCRIPTION_LENGTH } from './transfer-policy';

export type TransactionType = 'income' | 'expense' | 'transfer';

/** Ingresos y gastos nacen `completed`; las patas de transferencias, `pending`. */
export type TransactionStatus = TransferStatus;

/** Lista fija: la API la define en su código (`ALLOWED_CATEGORIES`). */
export const CATEGORIES = [
  'salary',
  'freelance',
  'rent',
  'groceries',
  'transport',
  'entertainment',
  'utilities',
  'health',
  'transfer',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

const CATEGORY_LABELS: Record<Category, string> = {
  salary: 'Sueldo',
  freelance: 'Freelance',
  rent: 'Alquiler',
  groceries: 'Supermercado',
  transport: 'Transporte',
  entertainment: 'Entretenimiento',
  utilities: 'Servicios',
  health: 'Salud',
  transfer: 'Transferencia',
  other: 'Otros',
};

export interface Transaction {
  readonly id: string;
  readonly accountId: string;
  readonly type: TransactionType;
  /** Solo en transferencias: `out` es la pata de salida, `in` la de entrada. */
  readonly direction: 'in' | 'out' | null;
  /** Siempre positivo, en la moneda de la cuenta. Si suma o resta lo dice `isCredit`. */
  readonly amount: Money;
  readonly category: Category;
  readonly description: string;
  readonly status: TransactionStatus;
  /** Solo en transferencias: la cuenta de la otra pata. */
  readonly counterpartAccountId: string | null;
  readonly transferId: string | null;
  readonly createdAt: Date;
}

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category];
}

const INCOME_CATEGORIES: readonly Category[] = ['salary', 'freelance', 'other'];

/**
 * Categorías que se ofrecen al cargar o editar un movimiento, según su tipo. Es una decisión de producto:
 * la API acepta cualquier categoría en cualquier tipo, pero un gasto "Sueldo" no tiene sentido.
 * `transfer` es solo de transferencias, y "Otros" vale para los dos.
 */
export function categoriesFor(type: 'income' | 'expense'): Category[] {
  return type === 'income'
    ? [...INCOME_CATEGORIES]
    : CATEGORIES.filter((c) => c === 'other' || (c !== 'transfer' && !INCOME_CATEGORIES.includes(c)));
}

// ---------------------------------------------------------------------------
// Edición
// ---------------------------------------------------------------------------

/**
 * Solo se editan ingresos y gastos, y solo categoría y descripción. El monto es inmutable y las
 * transferencias no se editan (la API responde 400). La UI no ofrece editar en lugar de dejar que falle.
 */
export function canEdit(transaction: Transaction): transaction is EditableTransaction {
  return transaction.type !== 'transfer';
}

export type EditableTransaction = Transaction & { readonly type: 'income' | 'expense' };

export interface MetadataChanges {
  readonly category?: Category;
  readonly description?: string;
}

export type MetadataViolation =
  | { readonly code: 'not-editable' }
  | { readonly code: 'category-not-selectable' }
  | { readonly code: 'description-too-long'; readonly max: number };

export function validateMetadataEdit(transaction: Transaction, changes: MetadataChanges): MetadataViolation[] {
  if (!canEdit(transaction)) {
    return [{ code: 'not-editable' }];
  }

  const violations: MetadataViolation[] = [];
  if (changes.category !== undefined && !categoriesFor(transaction.type).includes(changes.category)) {
    violations.push({ code: 'category-not-selectable' });
  }
  if (changes.description !== undefined && changes.description.length > MAX_DESCRIPTION_LENGTH) {
    violations.push({ code: 'description-too-long', max: MAX_DESCRIPTION_LENGTH });
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Presentación de movimientos
// ---------------------------------------------------------------------------

/**
 * Si el movimiento suma a la cuenta (ingreso o pata de entrada) o resta (gasto o pata de salida).
 * Es la misma regla que usa la API para calcular el saldo. La UI la usa para el signo y el color de cada fila.
 */
export function isCredit(transaction: Transaction): boolean {
  return transaction.type === 'income' || (transaction.type === 'transfer' && transaction.direction === 'in');
}

/**
 * - `sent` / `received`: transferencia con otro usuario.
 * - `internal-out` / `internal-in`: entre cuentas propias. Se muestran como dos filas vinculadas,
 *   "Entre tus cuentas", y no cuentan como ingreso ni como gasto.
 */
export type TransferLegKind = 'sent' | 'received' | 'internal-out' | 'internal-in';

/** Clasifica una pata de transferencia. Devuelve `null` para ingresos y gastos. */
export function classifyTransferLeg(
  transaction: Transaction,
  ownAccountIds: ReadonlySet<string>,
): TransferLegKind | null {
  if (transaction.type !== 'transfer') {
    return null;
  }
  if (transaction.direction === null) {
    throw new RangeError(`Transferencia sin dirección: ${transaction.id}`);
  }

  const internal = transaction.counterpartAccountId !== null && ownAccountIds.has(transaction.counterpartAccountId);
  if (internal) {
    return transaction.direction === 'out' ? 'internal-out' : 'internal-in';
  }
  return transaction.direction === 'out' ? 'sent' : 'received';
}
