import { money } from './money';
import {
  checkFunds,
  hasCurrencyIncident,
  isPossibleDuplicate,
  MAX_DESCRIPTION_LENGTH,
  RecentTransfer,
  TransferDraft,
  validateTransaction,
  validateTransfer,
  Violation,
} from './transfer-policy';

/** Busca una violación por código. Portable: `toContain` con objetos compara distinto en Jasmine que en Jest/Vitest. */
const find = (violations: readonly Violation[], code: Violation['code']) => violations.find((v) => v.code === code);

const ars = (minor: number) => money(minor, 'ARS');
const usd = (minor: number) => money(minor, 'USD');

const ownDraft = (overrides: Partial<TransferDraft> = {}): TransferDraft => ({
  from: { accountId: 'acc-ars', currency: 'ARS' },
  to: { kind: 'own', accountId: 'acc-ars-2', currency: 'ARS' },
  amount: ars(10000),
  description: '',
  ...overrides,
});

describe('transfer-policy', () => {
  describe('checkFunds() — regla de fondos única', () => {
    it('permite un monto menor al disponible', () => {
      expect(checkFunds(ars(100), ars(1000))).toBe(null);
    });

    it('permite un monto igual al disponible (misma regla que la API)', () => {
      expect(checkFunds(ars(1000), ars(1000))).toBe(null);
    });

    it('rechaza un monto mayor al disponible e informa ambos valores', () => {
      expect(checkFunds(ars(1001), ars(1000))).toEqual({
        code: 'insufficient-funds',
        available: ars(1000),
        requested: ars(1001),
      });
    });

    it('con disponible cero, cualquier débito es fondos insuficientes', () => {
      expect(checkFunds(ars(1), ars(0))?.code).toBe('insufficient-funds');
    });

    it('con disponible negativo, bloquea todo débito con un motivo propio', () => {
      expect(checkFunds(ars(1), ars(-14500000))).toEqual({ code: 'negative-balance', available: ars(-14500000) });
    });
  });

  describe('validateTransfer()', () => {
    it('acepta una transferencia válida entre cuentas propias de la misma moneda', () => {
      expect(validateTransfer(ownDraft(), ars(100000))).toEqual([]);
    });

    it('rechaza la misma cuenta como origen y destino', () => {
      const draft = ownDraft({ to: { kind: 'own', accountId: 'acc-ars', currency: 'ARS' } });

      expect(find(validateTransfer(draft, ars(100000)), 'same-account')).toEqual({ code: 'same-account' });
    });

    it('rechaza montos que no son positivos', () => {
      const violations = validateTransfer(ownDraft({ amount: ars(0) }), ars(100000));

      expect(find(violations, 'amount-not-positive')).toEqual({ code: 'amount-not-positive' });
    });

    it('bloquea entre cuentas propias de distinta moneda', () => {
      const draft = ownDraft({ to: { kind: 'own', accountId: 'acc-usd', currency: 'USD' } });

      expect(find(validateTransfer(draft, ars(100000)), 'currency-mismatch')).toEqual({
        code: 'currency-mismatch',
        from: 'ARS',
        to: 'USD',
        source: 'own',
      });
    });

    it('hacia otro usuario, bloquea si la moneda declarada no coincide', () => {
      const draft = ownDraft({
        to: { kind: 'external', accountId: 'acc-ana', currency: 'USD', currencySource: 'declared' },
      });

      expect(find(validateTransfer(draft, ars(100000)), 'currency-mismatch')).toEqual({
        code: 'currency-mismatch',
        from: 'ARS',
        to: 'USD',
        source: 'declared',
      });
    });

    it('hacia otro usuario, permite si la moneda declarada coincide', () => {
      const draft = ownDraft({
        to: { kind: 'external', accountId: 'acc-ana', currency: 'ARS', currencySource: 'declared' },
      });

      expect(validateTransfer(draft, ars(100000))).toEqual([]);
    });

    it('si la moneda del destino está verificada, se aplica la misma regla', () => {
      const draft = ownDraft({
        to: { kind: 'external', accountId: 'acc-ana', currency: 'USD', currencySource: 'verified' },
      });

      expect(find(validateTransfer(draft, ars(100000)), 'currency-mismatch')).toEqual({
        code: 'currency-mismatch',
        from: 'ARS',
        to: 'USD',
        source: 'verified',
      });
    });

    it('aplica la regla de fondos contra el disponible', () => {
      const violations = validateTransfer(ownDraft({ amount: ars(100001) }), ars(100000));

      expect(find(violations, 'insufficient-funds')).toEqual({
        code: 'insufficient-funds',
        available: ars(100000),
        requested: ars(100001),
      });
    });

    it('con moneda distinta no evalúa fondos: comparar ARS con USD no tiene sentido', () => {
      const draft = ownDraft({
        amount: usd(100),
        from: { accountId: 'acc-usd', currency: 'USD' },
        to: { kind: 'own', accountId: 'acc-ars', currency: 'ARS' },
      });

      const codes = validateTransfer(draft, usd(0)).map((v) => v.code);

      expect(codes).toContain('currency-mismatch');
      expect(codes).not.toContain('insufficient-funds');
    });

    it('rechaza descripciones de más de 500 caracteres', () => {
      const draft = ownDraft({ description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1) });

      expect(find(validateTransfer(draft, ars(100000)), 'description-too-long')).toEqual({
        code: 'description-too-long',
        max: MAX_DESCRIPTION_LENGTH,
      });
    });

    it('acepta una descripción de exactamente 500 caracteres', () => {
      const draft = ownDraft({ description: 'x'.repeat(MAX_DESCRIPTION_LENGTH) });

      expect(validateTransfer(draft, ars(100000))).toEqual([]);
    });

    it('devuelve todas las violaciones juntas, para mostrarlas por campo', () => {
      const draft = ownDraft({
        to: { kind: 'own', accountId: 'acc-ars', currency: 'ARS' },
        amount: ars(0),
        description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1),
      });

      const codes = validateTransfer(draft, ars(100000)).map((v) => v.code);

      expect(codes).toEqual(['same-account', 'amount-not-positive', 'description-too-long']);
    });
  });

  describe('validateTransaction() — ingresos y gastos', () => {
    it('un gasto aplica la misma regla de fondos que una transferencia', () => {
      const violations = validateTransaction({ type: 'expense', amount: ars(1001), description: '' }, ars(1000));

      expect(find(violations, 'insufficient-funds')).toEqual({
        code: 'insufficient-funds',
        available: ars(1000),
        requested: ars(1001),
      });
    });

    it('un gasto con disponible negativo se bloquea', () => {
      const codes = validateTransaction({ type: 'expense', amount: ars(1), description: '' }, ars(-1)).map(
        (v) => v.code,
      );

      expect(codes).toEqual(['negative-balance']);
    });

    it('un ingreso no depende del disponible', () => {
      expect(validateTransaction({ type: 'income', amount: ars(1000000), description: '' }, ars(-1))).toEqual([]);
    });

    it('ingresos y gastos exigen monto positivo y descripción de hasta 500 caracteres', () => {
      const codes = validateTransaction(
        { type: 'income', amount: ars(0), description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1) },
        ars(0),
      ).map((v) => v.code);

      expect(codes).toEqual(['amount-not-positive', 'description-too-long']);
    });
  });

  describe('hasCurrencyIncident() — detección después del envío', () => {
    it('no hay incidente si la pata destino llegó en la misma moneda', () => {
      expect(hasCurrencyIncident('ARS', 'ARS')).toBe(false);
    });

    it('hay incidente si la pata destino llegó en otra moneda (la moneda declarada era incorrecta)', () => {
      expect(hasCurrencyIncident('ARS', 'USD')).toBe(true);
    });
  });

  describe('isPossibleDuplicate() — aviso, no bloqueo', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    const recent = (overrides: Partial<RecentTransfer> = {}): RecentTransfer => ({
      fromAccountId: 'acc-ars',
      toAccountId: 'acc-ars-2',
      amount: ars(10000),
      createdAt: new Date('2026-11-28T11:59:00Z'),
      ...overrides,
    });

    it('avisa si hay una transferencia igual en los últimos 2 minutos', () => {
      expect(isPossibleDuplicate(ownDraft(), [recent()], now)).toBe(true);
    });

    it('no avisa si pasaron más de 2 minutos', () => {
      expect(isPossibleDuplicate(ownDraft(), [recent({ createdAt: new Date('2026-11-28T11:57:59Z') })], now)).toBe(
        false,
      );
    });

    it('no avisa si cambia el destino, el origen o el monto', () => {
      expect(isPossibleDuplicate(ownDraft(), [recent({ toAccountId: 'otra' })], now)).toBe(false);
      expect(isPossibleDuplicate(ownDraft(), [recent({ fromAccountId: 'otra' })], now)).toBe(false);
      expect(isPossibleDuplicate(ownDraft(), [recent({ amount: ars(10001) })], now)).toBe(false);
    });

    it('no compara montos de monedas distintas como iguales', () => {
      expect(isPossibleDuplicate(ownDraft(), [recent({ amount: usd(10000) })], now)).toBe(false);
    });

    it('sin transferencias recientes no avisa', () => {
      expect(isPossibleDuplicate(ownDraft(), [], now)).toBe(false);
    });
  });
});
