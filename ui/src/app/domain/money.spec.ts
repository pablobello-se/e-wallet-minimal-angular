import {
  add,
  compare,
  CurrencyMismatchError,
  formatMoney,
  fromApiAmount,
  isCurrency,
  isNegative,
  isZero,
  money,
  parseMoney,
  ParseMoneyResult,
  subtract,
  toApiAmount,
  zero,
} from './money';

// Intl separa símbolo y número con un espacio duro (U+00A0).
const NBSP = ' ';

describe('money', () => {
  describe('isCurrency()', () => {
    it('reconoce las monedas de la API', () => {
      expect(isCurrency('ARS')).toBe(true);
      expect(isCurrency('USD')).toBe(true);
      expect(isCurrency('EUR')).toBe(true);
      expect(isCurrency('BRL')).toBe(false);
      expect(isCurrency('ars')).toBe(false);
    });
  });

  describe('money()', () => {
    it('crea un monto en unidades menores', () => {
      expect(money(123456, 'ARS')).toEqual({ minor: 123456, currency: 'ARS' });
    });

    it('rechaza unidades menores que no son enteras', () => {
      expect(() => money(10.5, 'ARS')).toThrowError(RangeError);
    });

    it('rechaza enteros fuera del rango seguro', () => {
      expect(() => money(Number.MAX_SAFE_INTEGER + 1, 'ARS')).toThrowError(RangeError);
    });
  });

  describe('aritmética', () => {
    it('suma y resta en enteros, sin errores de punto flotante', () => {
      // 0.1 + 0.2 !== 0.3 en number; en unidades menores es exacto.
      expect(add(money(10, 'USD'), money(20, 'USD'))).toEqual(money(30, 'USD'));
      expect(subtract(money(30, 'USD'), money(10, 'USD'))).toEqual(money(20, 'USD'));
    });

    it('la resta puede dar negativo', () => {
      expect(subtract(money(100, 'ARS'), money(250, 'ARS'))).toEqual(money(-150, 'ARS'));
    });

    it('no permite operar con monedas distintas', () => {
      expect(() => add(money(100, 'ARS'), money(100, 'USD'))).toThrowError(CurrencyMismatchError);
      expect(() => subtract(money(100, 'ARS'), money(100, 'EUR'))).toThrowError(CurrencyMismatchError);
      expect(() => compare(money(100, 'USD'), money(100, 'EUR'))).toThrowError(CurrencyMismatchError);
    });

    it('compara montos de la misma moneda', () => {
      expect(compare(money(100, 'ARS'), money(200, 'ARS'))).toBe(-1);
      expect(compare(money(200, 'ARS'), money(200, 'ARS'))).toBe(0);
      expect(compare(money(300, 'ARS'), money(200, 'ARS'))).toBe(1);
    });

    it('identifica cero y negativos', () => {
      expect(isZero(zero('ARS'))).toBe(true);
      expect(isZero(money(1, 'ARS'))).toBe(false);
      expect(isNegative(money(-1, 'ARS'))).toBe(true);
      expect(isNegative(zero('ARS'))).toBe(false);
    });
  });

  describe('parseMoney() — formato es-AR estricto', () => {
    const ok = (input: string) => parseMoney(input, 'ARS');

    it('parsea enteros sin separadores', () => {
      expect(ok('1234')).toEqual({ ok: true, value: money(123400, 'ARS') });
    });

    it('parsea coma decimal con 1 o 2 decimales', () => {
      expect(ok('1234,5')).toEqual({ ok: true, value: money(123450, 'ARS') });
      expect(ok('1234,56')).toEqual({ ok: true, value: money(123456, 'ARS') });
      expect(ok('0,01')).toEqual({ ok: true, value: money(1, 'ARS') });
    });

    it('el punto es separador de miles, no decimal', () => {
      expect(ok('1.234')).toEqual({ ok: true, value: money(123400, 'ARS') });
      expect(ok('1.234.567,89')).toEqual({ ok: true, value: money(123456789, 'ARS') });
    });

    it('ignora espacios alrededor', () => {
      expect(ok('  1.234,56 ')).toEqual({ ok: true, value: money(123456, 'ARS') });
    });

    it('acepta cero: validar que sea positivo es una regla de la operación, no del parseo', () => {
      expect(ok('0')).toEqual({ ok: true, value: zero('ARS') });
    });

    it('nunca redondea en silencio: más de 2 decimales es un error', () => {
      expect(ok('10,005')).toEqual({ ok: false, error: 'too-many-decimals' });
    });

    it('rechaza el vacío', () => {
      expect(ok('')).toEqual({ ok: false, error: 'empty' });
      expect(ok('   ')).toEqual({ ok: false, error: 'empty' });
    });

    it('rechaza separadores de miles mal agrupados (evita leer "1.23" como 1,23)', () => {
      expect(ok('1.23')).toEqual({ ok: false, error: 'invalid-format' });
      expect(ok('12.34.567')).toEqual({ ok: false, error: 'invalid-format' });
      expect(ok('.123')).toEqual({ ok: false, error: 'invalid-format' });
    });

    it('rechaza cualquier otro formato', () => {
      const inputs = ['abc', '-5', '+5', '1e5', '1,', ',5', '1,2,3', '$100', '1 234'];
      const invalid: ParseMoneyResult = { ok: false, error: 'invalid-format' };

      // Se compara cada entrada junto a su resultado: si falla, el diff muestra cuál.
      expect(inputs.map((input) => [input, ok(input)])).toEqual(inputs.map((input) => [input, invalid]));
    });

    it('rechaza montos fuera del rango seguro', () => {
      expect(ok('999999999999999999')).toEqual({ ok: false, error: 'too-large' });
    });

    it('usa la moneda indicada', () => {
      expect(parseMoney('10', 'USD')).toEqual({ ok: true, value: money(1000, 'USD') });
    });
  });

  describe('formatMoney() — Intl es-AR', () => {
    it('formatea pesos', () => {
      expect(formatMoney(money(123456, 'ARS'))).toBe(`$${NBSP}1.234,56`);
    });

    it('distingue dólares de pesos', () => {
      expect(formatMoney(money(44000, 'USD'))).toBe(`US$${NBSP}440,00`);
    });

    it('formatea euros con el código, como define CLDR para es-AR', () => {
      expect(formatMoney(money(1000, 'EUR'))).toBe(`EUR${NBSP}10,00`);
    });

    it('formatea negativos', () => {
      expect(formatMoney(money(-14500000, 'ARS'))).toBe(`-$${NBSP}145.000,00`);
    });
  });

  describe('conversión con el amount de la API', () => {
    it('convierte el amount decimal a unidades menores', () => {
      expect(fromApiAmount(1234.56, 'ARS')).toEqual(money(123456, 'ARS'));
      expect(fromApiAmount(-145000, 'ARS')).toEqual(money(-14500000, 'ARS'));
    });

    it('corrige el error de punto flotante al multiplicar', () => {
      // 1.15 * 100 === 114.99999999999999 en number
      expect(fromApiAmount(1.15, 'USD')).toEqual(money(115, 'USD'));
      expect(fromApiAmount(0.1 + 0.2, 'USD')).toEqual(money(30, 'USD'));
    });

    it('si la API trae más de 2 decimales, redondea al centavo (mitad hacia afuera)', () => {
      expect(fromApiAmount(1.005, 'USD')).toEqual(money(101, 'USD'));
      expect(fromApiAmount(-1.005, 'USD')).toEqual(money(-101, 'USD'));
      expect(fromApiAmount(1.004, 'USD')).toEqual(money(100, 'USD'));
    });

    it('rechaza valores que no son números finitos', () => {
      expect(() => fromApiAmount(Number.NaN, 'ARS')).toThrowError(RangeError);
      expect(() => fromApiAmount(Number.POSITIVE_INFINITY, 'ARS')).toThrowError(RangeError);
    });

    it('convierte unidades menores al amount que espera la API', () => {
      expect(toApiAmount(money(123456, 'ARS'))).toBe(1234.56);
      expect(toApiAmount(money(1, 'ARS'))).toBe(0.01);
    });

    it('ida y vuelta conserva el valor', () => {
      const values = [0, 1, 99, 115, 123456, 85500000].map((minor) => money(minor, 'ARS'));

      expect(values.map((m) => fromApiAmount(toApiAmount(m), 'ARS'))).toEqual(values);
    });
  });
});
