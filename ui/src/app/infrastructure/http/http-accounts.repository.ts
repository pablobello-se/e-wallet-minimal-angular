import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { AccountsRepository } from '../../application/ports/accounts-repository';
import { Account } from '../../domain/account';
import { API_BASE_URL } from './api-base-url';
import { AccountDto } from './dtos';
import { call } from './http-call';
import { toAccount } from './mappers';

@Injectable()
export class HttpAccountsRepository extends AccountsRepository {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(): Promise<Account[]> {
    return call(this.http.get<{ accounts: AccountDto[] }>(`${this.baseUrl}/accounts`), 'accounts', (dto) =>
      dto.accounts.map(toAccount),
    );
  }
}
