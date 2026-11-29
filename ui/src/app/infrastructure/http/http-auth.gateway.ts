import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { AuthGateway, Session, User } from '../../application/ports/auth-gateway';
import { API_BASE_URL } from './api-base-url';
import { call } from './http-call';
import { LoginResponseDto, UserDto } from './dtos';

@Injectable()
export class HttpAuthGateway extends AuthGateway {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  login(email: string, password: string): Promise<Session> {
    return call(
      this.http.post<LoginResponseDto>(`${this.baseUrl}/auth/login`, { email, password }),
      'auth',
      (dto) => ({ token: dto.token, user: toUser(dto.user) }),
    );
  }

  currentUser(): Promise<User> {
    return call(this.http.get<{ user: UserDto }>(`${this.baseUrl}/auth/me`), 'auth', (dto) => toUser(dto.user));
  }
}

function toUser(dto: UserDto): User {
  return { id: dto.id, email: dto.email, name: dto.name };
}
