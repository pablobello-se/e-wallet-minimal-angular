import { TransactionQuery } from '../../application/ports/transactions-repository';
import { Category, isCategory, TransactionStatus, TransactionType } from '../../domain/transaction';

/**
 * Filtros del listado de movimientos. Viven en la URL (query params): se pueden compartir, sobreviven al
 * refresh y "atrás" funciona. Estas funciones traducen entre la URL y los filtros, sin Angular.
 */
export interface TransactionFilters {
  readonly accountId: string | null;
  readonly type: TransactionType | null;
  readonly category: Category | null;
  readonly status: TransactionStatus | null;
  readonly search: string;
  /** Desde 1. */
  readonly page: number;
  readonly pageSize: number;
}

export const PAGE_SIZES = [10, 25, 50] as const;

export const DEFAULT_FILTERS: TransactionFilters = {
  accountId: null,
  type: null,
  category: null,
  status: null,
  search: '',
  page: 1,
  pageSize: PAGE_SIZES[0],
};

export const TRANSACTION_TYPES: readonly TransactionType[] = ['income', 'expense', 'transfer'];
export const TRANSACTION_STATUSES: readonly TransactionStatus[] = ['completed', 'pending', 'failed'];

/** Los filtros que se cambian desde la UI. La página no: cambiar un filtro vuelve a la 1. */
export type FilterChanges = Partial<Omit<TransactionFilters, 'page' | 'pageSize'>>;

export type QueryParams = Readonly<Record<string, string | null | undefined>>;

/**
 * Lee los filtros de la URL. Un valor inválido (editado a mano o de un link viejo) se descarta en lugar
 * de mandarlo a la API, que respondería con un listado vacío sin explicar por qué.
 */
export function parseFilters(params: QueryParams): TransactionFilters {
  const pageSize = Number(params['pageSize']);
  return {
    accountId: params['accountId'] || null,
    type: oneOf(params['type'], TRANSACTION_TYPES),
    category: params['category'] && isCategory(params['category']) ? params['category'] : null,
    status: oneOf(params['status'], TRANSACTION_STATUSES),
    search: (params['search'] ?? '').trim(),
    page: positiveInteger(params['page']) ?? 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(pageSize) ? pageSize : DEFAULT_FILTERS.pageSize,
  };
}

/** Los filtros como query params. Omite los valores por defecto, para que la URL quede corta. */
export function toQueryParams(filters: TransactionFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.accountId) params['accountId'] = filters.accountId;
  if (filters.type) params['type'] = filters.type;
  if (filters.category) params['category'] = filters.category;
  if (filters.status) params['status'] = filters.status;
  if (filters.search) params['search'] = filters.search;
  if (filters.page !== DEFAULT_FILTERS.page) params['page'] = String(filters.page);
  if (filters.pageSize !== DEFAULT_FILTERS.pageSize) params['pageSize'] = String(filters.pageSize);
  return params;
}

/** Cambiar un filtro vuelve a la página 1: la página actual puede no existir con el filtro nuevo. */
export function changeFilters(filters: TransactionFilters, changes: FilterChanges): TransactionFilters {
  const next = { ...filters, ...changes, page: 1 };
  return { ...next, search: next.search.trim() };
}

/** Cambiar el tamaño de página también vuelve a la 1, por la misma razón. */
export function changePage(filters: TransactionFilters, page: number, pageSize: number): TransactionFilters {
  return { ...filters, page: pageSize === filters.pageSize ? page : 1, pageSize };
}

/** Si hay algún filtro aplicado. Distingue "no tenés movimientos" de "ningún resultado con estos filtros". */
export function hasActiveFilters(filters: TransactionFilters): boolean {
  return (
    filters.accountId !== null ||
    filters.type !== null ||
    filters.category !== null ||
    filters.status !== null ||
    filters.search !== ''
  );
}

/** La consulta para el caso de uso: solo los filtros con valor. */
export function toQuery(filters: TransactionFilters): TransactionQuery {
  return {
    ...(filters.accountId && { accountId: filters.accountId }),
    ...(filters.type && { type: filters.type }),
    ...(filters.category && { category: filters.category }),
    ...(filters.status && { status: filters.status }),
    ...(filters.search && { search: filters.search }),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

function oneOf<T extends string>(value: string | null | undefined, allowed: readonly T[]): T | null {
  return allowed.find((v) => v === value) ?? null;
}

function positiveInteger(value: string | null | undefined): number | null {
  return value && /^\d+$/.test(value) && Number(value) >= 1 ? Number(value) : null;
}
