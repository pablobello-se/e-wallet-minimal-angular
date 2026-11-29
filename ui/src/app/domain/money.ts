/**
 * Dinero como value object en unidades menores (centavos).
 *
 * Nunca se usa `number` decimal para montos: `0.1 + 0.2 !== 0.3`.
 * Las tres monedas de la API (ARS, USD, EUR) tienen 2 decimales.
 */

export const CURRENCIES = ['ARS', 'USD', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export function isCurrency(value: string): value is Currency {
  return (CURRENCIES as readonly string[]).includes(value);
}

export interface Money {
  /** Entero en unidades menores: 123456 = 1.234,56 */
  readonly minor: number;
  readonly currency: Currency;
}

const MINOR_PER_UNIT = 100;
const DECIMALS = 2;

/** Se lanza al operar con monedas distintas. Es un error de programación: la UI nunca debería llegar acá. */
export class CurrencyMismatchError extends Error {
  constructor(
    readonly left: Currency,
    readonly right: Currency,
  ) {
    super(`No se pueden operar montos en ${left} y ${right}`);
    this.name = 'CurrencyMismatchError';
  }
}

export function money(minor: number, currency: Currency): Money {
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError(`Las unidades menores deben ser un entero seguro: ${minor}`);
  }
  // Normaliza -0 a 0.
  return { minor: minor === 0 ? 0 : minor, currency };
}

export function zero(currency: Currency): Money {
  return money(0, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new CurrencyMismatchError(a.currency, b.currency);
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.minor + b.minor, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.minor - b.minor, a.currency);
}

/** -1 si a < b, 0 si son iguales, 1 si a > b. */
export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  return a.minor < b.minor ? -1 : a.minor > b.minor ? 1 : 0;
}

export function isZero(m: Money): boolean {
  return m.minor === 0;
}

export function isNegative(m: Money): boolean {
  return m.minor < 0;
}

// ---------------------------------------------------------------------------
// Entrada del usuario: formato es-AR estricto
// ---------------------------------------------------------------------------

export type ParseMoneyError = 'empty' | 'invalid-format' | 'too-many-decimals' | 'too-large';

export type ParseMoneyResult = { ok: true; value: Money } | { ok: false; error: ParseMoneyError };

/**
 * Parte entera: dígitos sin separadores ("1234") o agrupados de a 3 con punto ("1.234.567").
 * Parte decimal opcional, con coma. La cantidad de decimales se valida aparte para dar un error específico.
 */
const ES_AR_AMOUNT = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/;

/**
 * Convierte el texto que escribió el usuario en un monto.
 * No valida que sea positivo ni que alcance el saldo: eso es una regla de la operación.
 * Nunca redondea: más de 2 decimales es un error.
 */
export function parseMoney(input: string, currency: Currency): ParseMoneyResult {
  const text = input.trim();
  if (text === '') {
    return { ok: false, error: 'empty' };
  }

  const match = ES_AR_AMOUNT.exec(text);
  if (!match) {
    return { ok: false, error: 'invalid-format' };
  }

  const [, integerPart, decimalPart = ''] = match;
  if (decimalPart.length > DECIMALS) {
    return { ok: false, error: 'too-many-decimals' };
  }

  const units = Number(integerPart.replaceAll('.', ''));
  const cents = Number(decimalPart.padEnd(DECIMALS, '0'));
  const minor = units * MINOR_PER_UNIT + cents;
  if (!Number.isSafeInteger(minor)) {
    return { ok: false, error: 'too-large' };
  }

  return { ok: true, value: money(minor, currency) };
}

// ---------------------------------------------------------------------------
// Salida: Intl es-AR
// ---------------------------------------------------------------------------

const formatters = new Map<Currency, Intl.NumberFormat>();

function formatterFor(currency: Currency): Intl.NumberFormat {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency,
      minimumFractionDigits: DECIMALS,
      maximumFractionDigits: DECIMALS,
    });
    formatters.set(currency, formatter);
  }
  return formatter;
}

/** "$ 1.234,56", "US$ 440,00", "EUR 10,00" (así lo define CLDR para es-AR). La división es solo para mostrar: no se opera con el resultado. */
export function formatMoney(m: Money): string {
  return formatterFor(m.currency).format(m.minor / MINOR_PER_UNIT);
}

// ---------------------------------------------------------------------------
// Borde con la API: `amount` es un decimal (REAL en SQLite)
// ---------------------------------------------------------------------------

/**
 * Convierte el `amount` decimal de la API a unidades menores.
 * `toPrecision(15)` descarta el ruido del punto flotante (1.15 * 100 = 114.99999999999999).
 * Si la API trae más de 2 decimales (los acepta), se redondea al centavo, mitad hacia afuera:
 * es un dato que ya está registrado, no una entrada del usuario.
 */
export function fromApiAmount(amount: number, currency: Currency): Money {
  if (!Number.isFinite(amount)) {
    throw new RangeError(`amount inválido: ${amount}`);
  }
  const sign = amount < 0 ? -1 : 1;
  const scaled = Number((Math.abs(amount) * MINOR_PER_UNIT).toPrecision(15));
  return money(sign * Math.round(scaled), currency);
}

/** Convierte unidades menores al `amount` decimal que espera la API. */
export function toApiAmount(m: Money): number {
  return m.minor / MINOR_PER_UNIT;
}
