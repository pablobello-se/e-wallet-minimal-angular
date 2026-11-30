import { Account } from '../../domain/account';
import { formatMoney } from '../../domain/money';
import {
  canEdit,
  categoryLabel,
  classifyTransferLeg,
  isCredit,
  Transaction,
  TransactionStatus,
  TransactionType,
  TransferLegKind,
} from '../../domain/transaction';

/** Lo que muestra una fila del listado. Se arma acá para que el template no tenga lógica. */
export interface TransactionRow {
  readonly id: string;
  readonly title: string;
  /** "Ingreso", "Gasto", "Enviada", "Recibida" o "Entre tus cuentas". */
  readonly kind: string;
  readonly category: string;
  readonly accountName: string;
  /** Solo en transferencias: "Hacia Ahorro", "Para acc-ana"... */
  readonly counterpart: string | null;
  readonly credit: boolean;
  /** Con signo: "+$ 1.000,00" o "−$ 1.000,00". */
  readonly amount: string;
  readonly status: TransactionStatus;
  /** `null` si está completado: solo se marca lo que no terminó. */
  readonly statusLabel: string | null;
  readonly date: string;
  readonly editable: boolean;
}

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Ingreso',
  expense: 'Gasto',
  transfer: 'Transferencia',
};

export const STATUS_LABELS: Record<TransactionStatus, string> = {
  completed: 'Completado',
  pending: 'En proceso',
  failed: 'Falló',
};

const LEG_LABELS: Record<TransferLegKind, { kind: string; title: string; counterpart: string }> = {
  sent: { kind: 'Enviada', title: 'Transferencia enviada', counterpart: 'Para' },
  received: { kind: 'Recibida', title: 'Transferencia recibida', counterpart: 'De' },
  'internal-out': { kind: 'Entre tus cuentas', title: 'Transferencia entre tus cuentas', counterpart: 'Hacia' },
  'internal-in': { kind: 'Entre tus cuentas', title: 'Transferencia entre tus cuentas', counterpart: 'Desde' },
};

const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' });

/** "−" (signo menos) y no "-" (guion): los lectores de pantalla lo leen como "menos". */
const MINUS = '−';

/**
 * @param accounts las cuentas propias, por id. Definen qué transferencias son "entre tus cuentas", y los
 *   nombres de cuenta. Si todavía no cargaron, se muestran los ids.
 */
export function toRow(transaction: Transaction, accounts: ReadonlyMap<string, Account>): TransactionRow {
  const nameOf = (id: string) => accounts.get(id)?.name ?? id;
  const leg = classifyTransferLeg(transaction, new Set(accounts.keys()));
  const labels = leg ? LEG_LABELS[leg] : null;
  const credit = isCredit(transaction);

  return {
    id: transaction.id,
    title: transaction.description || labels?.title || categoryLabel(transaction.category),
    kind: labels?.kind ?? TYPE_LABELS[transaction.type],
    category: categoryLabel(transaction.category),
    accountName: nameOf(transaction.accountId),
    counterpart:
      labels && transaction.counterpartAccountId
        ? `${labels.counterpart} ${nameOf(transaction.counterpartAccountId)}`
        : null,
    credit,
    amount: `${credit ? '+' : MINUS}${formatMoney(transaction.amount)}`,
    status: transaction.status,
    statusLabel: transaction.status === 'completed' ? null : STATUS_LABELS[transaction.status],
    date: dateFormat.format(transaction.createdAt),
    editable: canEdit(transaction),
  };
}
