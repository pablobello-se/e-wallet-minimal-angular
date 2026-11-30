import { money } from '../../domain/money';
import { parseErrorMessage, violationMessage } from './violation-message';

const NBSP = ' ';

describe('violationMessage', () => {
  it('fondos insuficientes dice cuánto hay disponible', () => {
    const message = violationMessage({
      code: 'insufficient-funds',
      available: money(150000, 'ARS'),
      requested: money(200000, 'ARS'),
    });

    expect(message).toBe(`Supera tu disponible de $${NBSP}1.500,00.`);
  });

  it('con saldo negativo explica por qué no se puede debitar', () => {
    expect(violationMessage({ code: 'negative-balance', available: money(-100, 'ARS') })).toContain('negativo');
  });

  it('descripción larga dice el máximo', () => {
    expect(violationMessage({ code: 'description-too-long', max: 500 })).toBe(
      'La descripción puede tener hasta 500 caracteres.',
    );
  });
});

describe('parseErrorMessage', () => {
  it('explica el formato esperado', () => {
    expect(parseErrorMessage('invalid-format')).toBe('Usá el formato 1.234,56.');
    expect(parseErrorMessage('too-many-decimals')).toBe('Usá hasta dos decimales.');
  });
});
