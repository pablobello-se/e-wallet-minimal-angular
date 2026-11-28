/**
 * Formato de la API, tal cual llega. Solo se usa dentro de `infrastructure/`: los mappers lo traducen
 * al modelo de dominio y nadie más lo ve.
 * Los campos de texto que vienen de la base se tipan como `string` (y no como uniones) a propósito:
 * el mapper es el que valida que sean valores conocidos.
 */

export interface UserDto {
  id: string;
  email: string;
  name: string;
}

export interface LoginResponseDto {
  token: string;
  user: UserDto;
}

export interface AccountDto {
  id: string;
  userId: string;
  name: string;
  currency: string;
  createdAt: string;
  /** Decimal (REAL en SQLite). Solo cuenta movimientos `completed`. */
  balance: number;
}

export interface TransactionDto {
  id: string;
  accountId: string;
  type: string;
  direction: string | null;
  /** Decimal, siempre positivo. */
  amount: number;
  currency: string;
  category: string | null;
  description: string | null;
  status: string;
  counterpartAccountId: string | null;
  transferId: string | null;
  /** ISO 8601. */
  createdAt: string;
}

export interface PaginationDto {
  page: number;
  pageSize: number;
  total: number;
}

export interface TransferDto {
  id: string;
  status: string;
  from: TransactionDto | null;
  to: TransactionDto | null;
}

/** Cuerpos de error que manda la API (además del HTML de los 500). */
export interface ValidationErrorsDto {
  errors: { field: string; message: string }[];
}

export interface MessageErrorDto {
  error: string;
}
