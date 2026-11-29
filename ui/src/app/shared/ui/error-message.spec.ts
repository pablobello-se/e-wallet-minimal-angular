import { DomainError } from '../../domain/errors';
import { errorMessage } from './error-message';

describe('errorMessage()', () => {
  it('cada error de dominio tiene un mensaje propio, en español', () => {
    const errors: DomainError[] = [
      { kind: 'validation', fields: [] },
      { kind: 'insufficient-funds' },
      { kind: 'not-found', resource: 'account' },
      { kind: 'unauthorized' },
      { kind: 'same-account' },
      { kind: 'not-editable' },
      { kind: 'network' },
      { kind: 'unexpected' },
    ];

    const messages = errors.map(errorMessage);

    expect(new Set(messages).size).toBe(errors.length);
    expect(messages.every((m) => m.length > 0)).toBe(true);
  });

  it('distingue la cuenta destino inexistente', () => {
    expect(errorMessage({ kind: 'not-found', resource: 'destination-account' })).toBe('La cuenta destino no existe.');
  });

  it('separa "sin conexión" de un error inesperado', () => {
    expect(errorMessage({ kind: 'network' })).toContain('Sin conexión');
    expect(errorMessage({ kind: 'unexpected' })).toContain('Ocurrió un error');
  });
});
