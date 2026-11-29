import { Currency } from '../../domain/money';

/**
 * Moneda de una cuenta de otro usuario.
 * Hoy la API no lo permite (`GET /accounts/:id` ajena devuelve 404 y no hay búsqueda), así que el adapter
 * responde siempre `null` y la política usa la moneda declarada. Si el backend agrega una búsqueda de
 * destinatario, solo cambia el adapter y la moneda pasa a ser `verified`.
 */
export abstract class AccountDirectory {
  abstract currencyOf(accountId: string): Promise<Currency | null>;
}
