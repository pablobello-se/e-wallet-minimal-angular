import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { NewTransfer, TransferSnapshot, TransfersRepository } from '../../application/ports/transfers-repository';
import { API_BASE_URL } from './api-base-url';
import { TransferDto } from './dtos';
import { call } from './http-call';
import { toApiNewTransfer, toTransferSnapshot } from './mappers';

@Injectable()
export class HttpTransfersRepository extends TransfersRepository {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  create(input: NewTransfer): Promise<TransferSnapshot> {
    return call(
      this.http.post<{ transfer: TransferDto }>(`${this.baseUrl}/transfers`, toApiNewTransfer(input)),
      'transfers',
      (dto) => toTransferSnapshot(dto.transfer),
    );
  }

  get(id: string): Promise<TransferSnapshot> {
    return call(
      this.http.get<{ transfer: TransferDto }>(`${this.baseUrl}/transfers/${encodeURIComponent(id)}`),
      'transfer',
      (dto) => toTransferSnapshot(dto.transfer),
    );
  }
}
