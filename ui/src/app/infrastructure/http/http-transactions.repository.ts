import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { OperationFailed } from '../../application/ports/operation-failed';
import {
  NewTransaction,
  Page,
  TransactionQuery,
  TransactionsRepository,
} from '../../application/ports/transactions-repository';
import { MetadataChanges, Transaction } from '../../domain/transaction';
import { API_BASE_URL } from './api-base-url';
import { PaginationDto, TransactionDto } from './dtos';
import { call } from './http-call';
import { toApiNewTransaction, toTransaction } from './mappers';

/** Máximo que acepta la API por página. */
const MAX_PAGE_SIZE = 50;

/**
 * Límite de páginas al traer todas las pendientes. Superarlo (más de 1.000 transferencias en proceso) es
 * una situación anómala: se falla en lugar de devolver una lista incompleta, porque una pendiente que
 * falta haría que el disponible quede sobreestimado.
 */
const MAX_PENDING_PAGES = 20;

@Injectable()
export class HttpTransactionsRepository extends TransactionsRepository {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(query: TransactionQuery): Promise<Page<Transaction>> {
    return call(
      this.http.get<{ transactions: TransactionDto[]; pagination: PaginationDto }>(`${this.baseUrl}/transactions`, {
        params: toParams(query),
      }),
      'transactions',
      (dto) => ({
        items: dto.transactions.map(toTransaction),
        page: dto.pagination.page,
        pageSize: dto.pagination.pageSize,
        total: dto.pagination.total,
      }),
    );
  }

  /**
   * Recorre todas las páginas de transferencias `pending`. Si una se liquida mientras se pagina, la lista
   * se corre y se podría repetir una fila: se deduplica por id.
   */
  async listPending(): Promise<Transaction[]> {
    const byId = new Map<string, Transaction>();
    for (let page = 1; page <= MAX_PENDING_PAGES; page++) {
      const result = await this.list({ status: 'pending', type: 'transfer', page, pageSize: MAX_PAGE_SIZE });
      for (const t of result.items) byId.set(t.id, t);
      if (page * MAX_PAGE_SIZE >= result.total) {
        return [...byId.values()];
      }
    }
    throw new OperationFailed({ kind: 'unexpected' });
  }

  create(input: NewTransaction): Promise<Transaction> {
    return call(
      this.http.post<{ transaction: TransactionDto }>(`${this.baseUrl}/transactions`, toApiNewTransaction(input)),
      'transactions',
      (dto) => toTransaction(dto.transaction),
    );
  }

  updateMetadata(id: string, changes: MetadataChanges): Promise<Transaction> {
    return call(
      this.http.patch<{ transaction: TransactionDto }>(
        `${this.baseUrl}/transactions/${encodeURIComponent(id)}`,
        changes,
      ),
      'transaction',
      (dto) => toTransaction(dto.transaction),
    );
  }
}

function toParams(query: TransactionQuery): HttpParams {
  let params = new HttpParams().set('page', query.page).set('pageSize', query.pageSize);
  if (query.accountId) params = params.set('accountId', query.accountId);
  if (query.type) params = params.set('type', query.type);
  if (query.category) params = params.set('category', query.category);
  if (query.status) params = params.set('status', query.status);
  if (query.search) params = params.set('search', query.search);
  return params;
}
